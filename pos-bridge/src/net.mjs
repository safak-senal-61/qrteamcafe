import net from 'node:net';

/**
 * POS cihazına TCP üzerinden mesaj gönderir ve yanıtı döner.
 * Cihazlar genelde bağlantıyı açık tutup yanıtı parçalı gönderdiği için
 * yanıt, sessizlik süresi dolunca ya da bağlantı kapanınca tamamlanır.
 */
export function sendTcp({ host, port, payload, timeoutMs = 60000, idleMs = 1500 }) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const chunks = [];
    let finished = false;
    let idleTimer = null;

    const done = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      if (idleTimer) clearTimeout(idleTimer);
      socket.destroy();

      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (error) return reject(error);
      resolve(text);
    };

    const deadline = setTimeout(() => {
      done(new Error(`Cihaz ${timeoutMs} ms içinde yanıt vermedi`));
    }, timeoutMs);

    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      socket.write(payload);
    });

    socket.on('data', (chunk) => {
      chunks.push(chunk);
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => done(), idleMs);
    });

    socket.on('end', () => done());
    socket.on('close', () => done());
    socket.on('timeout', () => done(new Error('Cihaz bağlantısı zaman aşımına uğradı')));
    socket.on('error', (error) => done(error));

    socket.connect(port, host);
  });
}

/** Cihazın portunun açık olup olmadığını hızlıca kontrol eder. */
export function probeTcp({ host, port, timeoutMs = 3000 }) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const finish = (ok) => {
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}
