const DB_NAME = 'kinmuhyou-template';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('templates');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('templates', mode);
    const request = action(tx.objectStore('templates'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('テンプレートの保存が中止されました。')); };
  });
}

export const getTemplate = () => transaction('readonly', store => store.get('current'));
export const putTemplate = template => transaction('readwrite', store => store.put(template, 'current'));
export const deleteTemplate = () => transaction('readwrite', store => store.delete('current'));
