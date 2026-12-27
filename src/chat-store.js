/**
 * MicroClaude local chat store.
 * IndexedDB is the primary store; localStorage is a fallback for restricted browsers.
 * No network requests are made and chat contents stay on this device.
 */
const DB_NAME = "microclaude-local";
const DB_VERSION = 1;
const CHAT_STORE = "chats";
const META_STORE = "meta";
const FALLBACK_KEY = "microclaude.chats.v1";
const ACTIVE_KEY = "microclaude.activeChat.v1";

function makeId() {
  return globalThis.crypto?.randomUUID?.() ??
    "chat-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }

export class ChatStore {
  constructor() { this.dbPromise = null; this.useFallback = false; }

  async open() {
    if (this.useFallback || !globalThis.indexedDB) { this.useFallback = true; return null; }
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(CHAT_STORE)) {
            const chats = db.createObjectStore(CHAT_STORE, { keyPath: "id" });
            chats.createIndex("updatedAt", "updatedAt");
          }
          if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      }).catch(() => { this.useFallback = true; return null; });
    }
    return this.dbPromise;
  }

  readFallback() {
    try { return JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]"); }
    catch { return []; }
  }
  writeFallback(chats) { localStorage.setItem(FALLBACK_KEY, JSON.stringify(chats)); }
  async all() {
    const db = await this.open();
    if (!db) return this.readFallback().sort((a,b) => b.updatedAt-a.updatedAt);
    return new Promise((resolve, reject) => {
      const req = db.transaction(CHAT_STORE, "readonly").objectStore(CHAT_STORE).getAll();
      req.onsuccess = () => resolve(req.result.sort((a,b) => b.updatedAt-a.updatedAt));
      req.onerror = () => reject(req.error);
    });
  }
  async get(id) {
    const db = await this.open();
    if (!db) return this.readFallback().find(c => c.id === id) || null;
    return new Promise((resolve, reject) => {
      const req = db.transaction(CHAT_STORE, "readonly").objectStore(CHAT_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async put(chat) {
    const db = await this.open();
    if (!db) {
      const chats = this.readFallback(); const i = chats.findIndex(c => c.id === chat.id);
      if (i < 0) chats.push(chat); else chats[i] = chat;
      this.writeFallback(chats); return clone(chat);
    }
    return new Promise((resolve, reject) => {
      const req = db.transaction(CHAT_STORE, "readwrite").objectStore(CHAT_STORE).put(chat);
      req.onsuccess = () => resolve(clone(chat)); req.onerror = () => reject(req.error);
    });
  }
  async create(title = "Новый чат", model = "micro") {
    const now = Date.now();
    return this.put({ id: makeId(), title, model, createdAt: now, updatedAt: now, messages: [] });
  }
  async rename(id, title) {
    const chat = await this.get(id); if (!chat) return null;
    chat.title = String(title || "").trim().slice(0, 100) || "Новый чат";
    chat.updatedAt = Date.now(); return this.put(chat);
  }
  async append(id, message) {
    const chat = await this.get(id); if (!chat) throw new Error("Chat not found");
    const item = {
      id: message.id || makeId(),
      role: message.role === "assistant" ? "assistant" : "user",
      content: String(message.content ?? ""),
      createdAt: message.createdAt || Date.now()
    };
    chat.messages.push(item);
    if (chat.messages.length === 1 && chat.title === "Новый чат") {
      chat.title = item.content.replace(/\s+/g, " ").slice(0, 42) || "Новый чат";
    }
    chat.updatedAt = Date.now(); await this.put(chat); return clone(item);
  }
  async remove(id) {
    const db = await this.open();
    if (!db) { this.writeFallback(this.readFallback().filter(c => c.id !== id)); return; }
    return new Promise((resolve, reject) => {
      const req = db.transaction(CHAT_STORE, "readwrite").objectStore(CHAT_STORE).delete(id);
      req.onsuccess = () => resolve(); req.onerror = () => reject(req.error);
    });
  }
  async getActiveId() {
    const db = await this.open();
    if (!db) return localStorage.getItem(ACTIVE_KEY);
    return new Promise((resolve, reject) => {
      const req = db.transaction(META_STORE, "readonly").objectStore(META_STORE).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error);
    });
  }
  async setActiveId(id) {
    const db = await this.open();
    if (!db) { id ? localStorage.setItem(ACTIVE_KEY,id) : localStorage.removeItem(ACTIVE_KEY); return; }
    return new Promise((resolve, reject) => {
      const req = db.transaction(META_STORE, "readwrite").objectStore(META_STORE).put(id, ACTIVE_KEY);
      req.onsuccess = () => resolve(); req.onerror = () => reject(req.error);
    });
  }
  async exportAll() {
    return { format: "microclaude-chat-backup", version: 1, exportedAt: new Date().toISOString(), chats: await this.all() };
  }
  async importAll(payload) {
    if (!payload || payload.format !== "microclaude-chat-backup" || !Array.isArray(payload.chats)) {
      throw new Error("Неверный формат резервной копии");
    }
    for (const chat of payload.chats) {
      if (chat && typeof chat.id === "string" && Array.isArray(chat.messages)) await this.put(chat);
    }
    return this.all();
  }
}
