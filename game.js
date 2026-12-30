'use strict'
const $ = id => document.getElementById(id)
const board = $('board')
const effects = {}
const directions = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
const fine = matchMedia('(pointer:fine), (hover:hover)')
let sound = true
try { sound = localStorage.getItem('brix-match.sound') !== 'off' } catch {}
$('sound').setAttribute('aria-pressed',sound)
const volumes = {
  move:.35, push:.7, target:.7, undo:.7, restart:.7, complete:.7,
  impact:.42, land:.4, blocked:.36, tick:.34, timeout:.63
}
for (const [name,volume] of Object.entries(volumes)) {
  const audio = new Audio('assets/sfx/'+name+'.wav')
  audio.preload = 'auto'
  audio.volume = volume
  effects[name] = audio
}
function play(name) {
  if (!sound) return
  const a = effects[name]
  // Holding an arrow against a wall should produce a tap, not a buzz.
  if (name==='blocked' && !a.paused) return
  a.currentTime = 0
  a.play().catch(()=>{}) // Autoplay may require an initial gesture.
}
$('sound').onclick = ()=>{
  sound = !sound
  $('sound').setAttribute('aria-pressed',sound)
  try { localStorage.setItem('brix-match.sound',sound?'on':'off') } catch {}
  if (!sound) Object.values(effects).forEach(a=>a.pause())
  else play('target')
  focusBoard()
}

let game, current, cursor, lift, gesture, last, keyboard = false
const pieces = new Map()
const moves = []
const solved = new Set()
function focusBoard() { board.focus({preventScroll:true}) }
function position(el,point) {
  const left = 100*point.x/current.w+'%'
  const top = 100*point.y/(CELL*current.level.height)+'%'
  if (el.style.left!==left) el.style.left = left
  if (el.style.top!==top) el.style.top = top
}
function tile(cls,point) {
  const el = document.createElement('div')
  el.className = 'tile '+cls
  position(el,point)
  board.append(el)
  return el
}
function build() {
  current = game.board
  gesture = null
  const level = current.level
  board.replaceChildren()
  pieces.clear()
  board.style.setProperty('--cols',level.width)
  board.style.setProperty('--rows',level.height)
  for (const p of level.walls) tile('wall',current.coords(p))
  lift = current.lift && tile('lift',current.lift)
  for (const b of current.balls) {
    const el = tile('orb '+b.kind,b)
    el.dataset.id = b.id
    const gem = document.createElement('i')
    gem.className = 'gem '+b.kind
    el.append(gem)
    pieces.set(b,el)
  }
  cursor = tile('cursor',current.coords(current.cursor))
  const number = levels.indexOf(level)+1
  $('level-stat').textContent = number
  $('choose').setAttribute('aria-label','Level '+number+', choose level')
  $('score').textContent = game.score
}
function burst(el) {
  el.classList.add('pop')
  for (let i=0;i<8;i++) {
    const spark = document.createElement('i')
    spark.className = 'spark'
    spark.style.setProperty('--a',45*i+'deg')
    el.append(spark)
  }
  setTimeout(()=>el.remove(),410)
}
function text(el,value) {
  if (el.textContent!==value) el.textContent = value
}
function render() {
  if (game.board!==current) build()
  const b = current
  const seconds = Math.ceil(game.time/1000)
  text($('time'),Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'))
  $('clock').classList.toggle('urgent',seconds<=10)
  if (lift) position(lift,b.lift)
  let matched = false
  for (const [ball,el] of pieces) {
    position(el,ball)
    if (!b.balls.includes(ball)) {
      pieces.delete(ball)
      burst(el)
      matched = true
    }
  }
  if (matched) play('target')
  cursor.hidden = !b.selected && !keyboard
  cursor.classList.toggle('selected',!!b.selected)
  position(cursor,b.selected || b.coords(b.cursor))
  $('undo').disabled = !moves.length || game.phase!=='playing'
  const hint = b.selected
    ? (keyboard?'Use ← or → to slide · Space to release':'Tap to either side to slide · Tap the orb to release')
    : (keyboard?'Arrow keys to move · Space to pick up':fine.matches?'Click an orb or use the arrow keys and Space':'Swipe an orb left or right to match colors')
  text($('hint'),hint)
}

// Snapshots are taken before a slide, never on cursor movement or timer ticks.
function snapshot(b) {
  const copy = new Board(b.level)
  copy.balls = b.balls.map(ball=>({...ball}))
  copy.selected = copy.balls.find(ball=>ball.id===b.selected?.id) || null
  copy.cursor = b.cursor
  copy.direction = b.direction
  copy.lift = b.lift && {...b.lift}
  return copy
}
function slide(dx) {
  const b = current
  const before = snapshot(b)
  const count = b.balls.length
  b.arrow(dx,0)
  if (b.pending || b.balls.length!==count || b.selected.x!==before.selected.x) {
    moves.push(before)
    if (moves.length>250) moves.shift()
    play('push')
  } else play('blocked')
  game.checkClear()
}
function undo() {
  if (!moves.length || game.phase!=='playing') return
  game.board = moves.pop()
  game.ticks = 0
  play('undo')
  render()
  focusBoard()
}
function begin(index) {
  solved.clear()
  game = new Game(levels,index)
  resetView()
}
function resetView() {
  moves.length = 0
  keyboard = false
  last = performance.now()
  render()
}
function restart() {
  if (game.phase!=='playing' && game.phase!=='over') return
  game.board = new Board(current.level)
  game.phase = 'playing'
  game.time = current.level.seconds*1000
  game.ticks = 0
  play('restart')
  resetView()
  focusBoard()
}
$('undo').onclick = undo
$('restart').onclick = restart

function paused() { return document.hidden || !!document.querySelector('dialog[open]') }
function showResult() {
  const over = game.phase==='over'
  const complete = game.phase==='complete'
  if (!over) {
    solved.add(current.level)
    play('complete')
  } else play('timeout')
  $('score').textContent = game.score
  $('win-title').textContent = over?'Time’s up!':complete?'All 15 levels cleared!':'Level complete!'
  $('result').textContent = over?'Try this board again with a fresh timer.':'Total score · '+game.score
  $('advance').textContent = over?'Restart level':complete?'Play again':'Next level'
  $('win').showModal()
}
function update() {
  render()
  if (game.phase!=='playing' && !$('win').open) showResult()
}
function frame(now) {
  if (!paused() && game.phase==='playing') {
    const seconds = Math.ceil(game.time/1000)
    const falling = current.falling.size
    const count = current.balls.length
    const bounced = game.advance(Math.max(0,now-last))
    const left = Math.ceil(game.time/1000)
    // Play at most one incidental cue per frame. Matches and results take priority.
    if (game.phase==='playing' && count===current.balls.length) {
      if (left<=3 && left<seconds) play('tick')
      else if (bounced) play('impact')
      else if (falling && !current.falling.size) play('land')
    }
    update()
  }
  last = now
  requestAnimationFrame(frame)
}
document.addEventListener('visibilitychange',()=>{last=performance.now();gesture=null})
$('win').oncancel = e=>e.preventDefault()
$('advance').onclick = ()=>{
  $('win').close()
  if (game.phase==='over') restart()
  else if (game.phase==='complete') begin()
  else { game.next(); resetView() }
  focusBoard()
}
function picker() {
  $('choices').replaceChildren()
  levels.forEach((level,i)=>{
    const button = document.createElement('button')
    button.textContent = i+1
    button.setAttribute('aria-label','Level '+(i+1))
    if (level===current.level) button.setAttribute('aria-current','true')
    if (solved.has(level)) button.className = 'solved'
    button.onclick = ()=>{
      $('picker').close()
      $('win').close()
      play('restart')
      begin(i)
      focusBoard()
    }
    $('choices').append(button)
  })
  $('picker').showModal()
  $('choices').querySelector('[aria-current]').focus()
}
$('choose').onclick = picker
$('other').onclick = picker
$('help').onclick = ()=>$('guide').showModal()
for (const button of document.querySelectorAll('.close')) button.onclick = ()=>button.closest('dialog').close()
for (const d of document.querySelectorAll('dialog')) {
  d.onclose = ()=>{
    last = performance.now()
    if (!paused()) focusBoard()
  }
}

window.addEventListener('keydown',e=>{
  if (paused() || game.phase!=='playing' || e.altKey || e.metaKey || e.ctrlKey) return
  if (e.key===' ' && e.target.tagName==='BUTTON') return
  if (!Object.hasOwn(directions,e.key) && ![' ','z','Z','r','R','Escape'].includes(e.key)) return
  e.preventDefault()
  if (e.repeat && !Object.hasOwn(directions,e.key)) return
  if (e.key.toLowerCase()==='z') return undo()
  if (e.key.toLowerCase()==='r') return restart()
  if (current.falling.size) return
  focusBoard()
  keyboard = true
  if (e.key===' ' || e.key==='Escape') {
    if (e.key===' ' || current.selected) current.toggle()
    play('move')
  } else {
    const [dx,dy] = directions[e.key]
    if (dx && current.selected) slide(dx)
    else {
      const old = current.cursor
      current.arrow(dx,dy)
      if (old!==current.cursor) play('move')
    }
  }
  update()
})
board.onpointerdown = e=>{
  if (!e.isPrimary || e.button!==0 || paused() || game.phase!=='playing' || current.falling.size) return
  board.setPointerCapture(e.pointerId)
  const el = e.target.closest('.orb')
  gesture = {x:e.clientX,y:e.clientY,pointer:e.pointerId,ball:el && current.balls.find(b=>b.id===Number(el.dataset.id))}
}
board.onpointercancel = ()=>{gesture=null}
board.onpointerup = e=>{
  if (gesture?.pointer!==e.pointerId) return
  const {x,y,ball} = gesture
  gesture = null
  if (paused() || game.phase!=='playing' || current.falling.size || (ball && !current.balls.includes(ball))) return
  keyboard = false
  const rect = board.getBoundingClientRect()
  const width = rect.width/current.w
  const delta = e.clientX-x
  const swipe = Math.abs(delta)>width*.32 && Math.abs(delta)>Math.abs(e.clientY-y)
  if (ball) {
    current.pending = 0
    current.cursor = current.cell(ball)
    current.selected = !swipe && current.selected===ball ? null : ball
    if (swipe) slide(Math.sign(delta))
    else play('move')
  } else if (current.selected) {
    const side = Math.floor((x-rect.left)/width)-current.selected.x
    if (swipe || side) slide(Math.sign(swipe?delta:side))
    else current.toggle()
  }
  update()
}

begin()
requestAnimationFrame(frame)
