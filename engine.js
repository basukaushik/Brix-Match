// One logical pixel per timer tick, independent of display scale.
const CELL = 48
class Board {
  constructor(level) {
    this.level = level
    this.w = level.width
    this.walls = new Set(level.walls)
    this.balls = level.balls.map(b => ({id:b.id, kind:b.kind, ...this.coords(b.p)}))
    this.lift = level.lift < 0 ? null : this.coords(level.lift)
    this.direction = -1
    this.cursor = level.cursor
    this.selected = null
    this.pending = 0
    this.falling = new Set()
  }
  coords(p) { return {x:p % this.w, y:Math.floor(p / this.w)*CELL} }
  cell(b) { return Math.round(b.y/CELL)*this.w + b.x }
  at(p) { return this.balls.find(b => this.cell(b) === p) }
  wall(x,y) {
    return this.walls.has(Math.floor(y/CELL)*this.w+x) ||
           this.walls.has(Math.ceil(y/CELL)*this.w+x)
  }
  overlaps(b,x,y) { return b && b.x === x && Math.abs(b.y-y) < CELL }
  occupied(x,y,except) {
    return this.wall(x,y) || this.balls.some(b => b!==except && this.overlaps(b,x,y))
  }
  riding(b) { return this.lift && b.x===this.lift.x && b.y+CELL===this.lift.y }
  toggle() {
    if (this.falling.size) return
    this.pending = 0
    this.selected = this.selected ? null : this.at(this.cursor) || null
  }
  arrow(dx,dy) {
    if (this.falling.size) return
    if (this.selected) {
      if (dx) {
        this.pending = dx
        this.slide()
      }
      return
    }
    const {x,y} = this.coords(this.cursor)
    if (x+dx>=0 && x+dx<this.w && y+dy*CELL>=0 && y+dy*CELL<this.level.height*CELL)
      this.cursor += dy*this.w+dx
  }
  slide() {
    const b = this.selected
    const x = b.x+this.pending
    // A rider can request a side exit before the next opening arrives.
    const rider = this.riding(b)
    const y = rider ? Math.round(b.y/CELL)*CELL : b.y
    if (this.overlaps(this.lift,x,y)) return
    if (rider && (Math.abs(y-b.y)>=CELL/8 || this.occupied(x,y))) return
    this.pending = 0
    if (this.wall(x,y)) return
    if (!this.occupied(x,y)) {
      b.x = x
      b.y = y
      this.cursor = this.cell(b)
    }
    this.match([b])
    this.findFalling()
  }
  match(moved) {
    const gone = new Set()
    for (const b of moved) {
      for (const other of this.balls) {
        if (b===other || b.kind!==other.kind) continue
        const dx = Math.abs(b.x-other.x)
        const dy = Math.abs(b.y-other.y)
        const side = dx===1 && (dy===0 || (this.riding(b) && dy<CELL/8))
        if (side || (dx===0 && dy===CELL)) {
          gone.add(b)
          gone.add(other)
        }
      }
    }
    if (!gone.size) return
    this.balls = this.balls.filter(b=>!gone.has(b))
    if (gone.has(this.selected)) {
      this.cursor = this.level.cursor
      this.selected = null
      this.pending = 0
    }
  }
  findFalling() {
    this.falling.clear()
    for (const b of this.balls) {
      if (!this.riding(b) && !this.occupied(b.x,b.y+1,b)) this.falling.add(b)
    }
  }
  tick() {
    const moved = []
    let bounced = false
    if (this.lift) {
      const l = this.lift
      const stack = []
      let y = l.y
      for (;;) {
        const b = this.balls.find(b=>b.x===l.x && b.y===y-CELL)
        if (!b) break
        stack.push(b)
        y = b.y
      }
      const blocked = () => this.direction<0 ? this.wall(l.x,y-1) : this.occupied(l.x,l.y+1)
      if (blocked()) {
        this.direction *= -1
        bounced = true
      }
      if (!blocked()) {
        l.y += this.direction
        for (const b of stack) {
          b.y += this.direction
          moved.push(b)
        }
      }
    }
    // Move bottom first so an unsupported column falls together.
    for (const b of [...this.balls].sort((a,b)=>b.y-a.y)) {
      if (!moved.includes(b) && !this.overlaps(this.lift,b.x,b.y+1) &&
          !this.occupied(b.x,b.y+1,b)) {
        b.y++
        moved.push(b)
      }
    }
    if (moved.length) this.match(moved)
    this.findFalling()
    if (this.selected) this.cursor = this.cell(this.selected)
    if (this.pending && !this.falling.size) this.slide()
    return bounced
  }
}

class Game {
  constructor(levels,firstIndex) {
    this.remaining = [...levels]
    this.score = 0
    this.next(firstIndex)
  }
  next(index = Math.floor(Math.random()*this.remaining.length)) {
    this.board = new Board(this.remaining.splice(index,1)[0])
    this.time = this.board.level.seconds*1000
    this.phase = 'playing'
    this.ticks = 0
  }
  checkClear() {
    if (this.phase!=='playing' || this.board.balls.length) return
    this.score += Math.ceil(this.time/1000)
    this.phase = this.remaining.length ? 'next' : 'complete'
  }
  advance(ms) {
    if (this.phase!=='playing') return
    let bounced = false
    // Resolve a clear at the instant of contact, even after a delayed frame.
    while (ms>0 && this.phase==="playing") {
      const elapsed = Math.min(ms,10-this.ticks,this.time)
      ms -= elapsed
      this.time -= elapsed
      this.ticks += elapsed
      if (this.time<=0) {
        this.phase = "over"
        break
      }
      if (this.ticks>=10) {
        this.ticks = 0
        if (this.board.tick()) bounced = true
        this.checkClear()
      }
    }
    return bounced
  }
}
if (typeof module!=='undefined') module.exports = {Board,Game,CELL}
