import net from 'node:net'

export async function findAvailablePort(preferredPort) {
  const server = net.createServer()
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(preferredPort, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolve(server.address().port)
    })
  }).catch((error) => {
    if (error.code !== 'EADDRINUSE') throw error
    return new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        server.removeListener('error', reject)
        resolve(server.address().port)
      })
    })
  })
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}
