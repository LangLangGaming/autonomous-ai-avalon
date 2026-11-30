import { ProviderError } from './providerInterface.js'

export class InferenceQueue {
  constructor({ concurrency = 2, maxQueue = 100 } = {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new RangeError('Inference queue concurrency must be a positive integer.')
    }
    if (!Number.isInteger(maxQueue) || maxQueue < 1) {
      throw new RangeError('Inference queue maxQueue must be a positive integer.')
    }
    this.concurrency = concurrency
    this.maxQueue = maxQueue
    this.#active = 0
    this.#queue = []
  }

  #active
  #queue

  getStatus() {
    return {
      concurrency: this.concurrency,
      active: this.#active,
      queued: this.#queue.length,
      maxQueue: this.maxQueue,
      completed: this.#completed,
      failed: this.#failed,
    }
  }

  #completed = 0
  #failed = 0

  enqueue(operation) {
    if (typeof operation !== 'function') {
      throw new TypeError('Inference queue operation must be a function.')
    }
    if (this.#active >= this.concurrency && this.#queue.length >= this.maxQueue) {
      throw new ProviderError(
        'INFERENCE_QUEUE_FULL',
        'The local inference queue is full.',
      )
    }
    return new Promise((resolve, reject) => {
      this.#queue.push({
        operation,
        resolve,
        reject,
      })
      this.#drain()
    })
  }

  #drain() {
    while (this.#active < this.concurrency && this.#queue.length > 0) {
      const item = this.#queue.shift()
      this.#active += 1
      Promise.resolve()
        .then(item.operation)
        .then((value) => {
          this.#completed += 1
          item.resolve(value)
        })
        .catch((error) => {
          this.#failed += 1
          item.reject(error)
        })
        .finally(() => {
          this.#active -= 1
          this.#drain()
        })
    }
  }
}
