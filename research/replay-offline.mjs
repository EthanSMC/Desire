// Verification mode: none of the experiment replayers may make a remote call.
globalThis.fetch = async () => {
  throw Error('Remote requests are disabled during the study verification')
}
