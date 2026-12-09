// One queue spans verification and candidate previews. Publishing also requires
// a live revision ticket: cancellation alone cannot recall a completed result.
class WorkQueue {
  tail = Promise.resolve();
  run<T>(signal:AbortSignal, task:()=>Promise<T>):Promise<T> {
    const result = this.tail.then(()=>{ signal.throwIfAborted(); return task(); });
    this.tail = result.then(()=>{},()=>{});
    return result;
  }
}
class Revision {
  controller = new AbortController();
  renew() {
    this.controller.abort();
    this.controller = new AbortController();
    return this.controller.signal;
  }
}
module.exports = {WorkQueue,Revision};
