# MicroClaude

A small, local-first web UI scaffold for the MicroClaude app.

## Current implementation

- `index.html`: responsive chat shell with a Claude-inspired visual direction, chat drawer, theme toggle, and message composer.
- `src/chat-store.js`: local chat persistence using IndexedDB, with a localStorage fallback.
- Each chat has its own ID, title, model identifier, timestamps, and message list.
- Create, reopen, rename-ready storage API, delete, export, and import chat history.
- No chat content is sent to a server by this scaffold.

## Run locally

Because the UI loads an ES module, serve the repository through a local HTTP server rather than opening `index.html` as a `file://` URL.

For example, with Python installed:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Important current limitations

This is the chat-history/UI foundation, not a connected language model yet. Sending a message saves it locally; it does not generate an assistant response. Model selection and MiniCode execution are placeholders until the transformer runtimes, tokenizers, and model files are integrated.

Chat data is stored in the browser profile on the current device. Clearing site data can erase it, so use **Экспорт памяти** to create a backup before clearing browser storage.
