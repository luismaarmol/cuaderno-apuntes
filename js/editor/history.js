/* Deshacer / rehacer por página. Guarda instantáneas del contenido y la posición del cursor.
   Escribir se agrupa por pausas; cada operación (dividir, mover, IA…) es un paso propio. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  class History {
    constructor(limit = 200) { this.limit = limit; this.stack = []; this.i = -1; }
    reset(state) { this.stack = [this.snap(state)]; this.i = 0; }
    snap(state) { return { blocks: Cu.util.clone(state.blocks), sel: state.sel ? { ...state.sel } : null, sig: JSON.stringify(state.blocks) }; }
    push(state) {
      const s = this.snap(state);
      if (this.stack[this.i] && this.stack[this.i].sig === s.sig) { this.stack[this.i].sel = s.sel; return false; }
      this.stack.length = this.i + 1; this.stack.push(s);
      if (this.stack.length > this.limit) this.stack.shift();
      this.i = this.stack.length - 1; return true;
    }
    canUndo() { return this.i > 0; }
    canRedo() { return this.i < this.stack.length - 1; }
    undo() { if (!this.canUndo()) return null; const sel = this.stack[this.i].sel; this.i--; return { blocks: Cu.util.clone(this.stack[this.i].blocks), sel: this.stack[this.i].sel || sel }; }
    redo() { if (!this.canRedo()) return null; this.i++; return { blocks: Cu.util.clone(this.stack[this.i].blocks), sel: this.stack[this.i].sel }; }
  }
  Cu.History = History;
})();
