const STORAGE_KEY = "advanced_notes_v2";

const seed = {
  folders: [
    { id: "f1", name: "考试复习", parent_id: null },
    { id: "f2", name: "微信开发", parent_id: null },
  ],
  notes: [
    {
      id: "n1",
      title: "复习大纲",
      content:
        "<p>输入 <span class='mention'>/</span> 可插入块。输入 <span class='mention'>[[</span> 可引用其他笔记。</p><p>这里写你的第一篇知识笔记。</p>",
      folder_id: "f1",
      is_favorite: false,
      tags: [],
    },
    {
      id: "n2",
      title: "接口文档",
      content: "<p>记录微信开发接口注意事项。</p>",
      folder_id: "f2",
      is_favorite: false,
      tags: [],
    },
  ],
  ai_logs: [],
};

const state = loadState();
let selectedNoteId = state.notes[0]?.id || null;
let mentionMode = false;
const uiState = {
  folderFilter: "all",
  collapsedFolders: {},
  openFolderMenuId: null,
  aiMode: "current",
  activeAITool: null,
};

const folderTreeEl = document.getElementById("folderTree");
const editorEl = document.getElementById("editor");
const titleEl = document.getElementById("noteTitle");
const backlinksListEl = document.getElementById("backlinksList");
const slashMenuEl = document.getElementById("slashMenu");
const selectToolbarEl = document.getElementById("selectToolbar");
const aiChatEl = document.getElementById("aiChat");

const newNoteBtn = document.getElementById("newNoteBtn");
const saveBtn = document.getElementById("saveBtn");
const favoriteBtn = document.getElementById("favoriteBtn");
const openAiBtn = document.getElementById("openAiBtn");
const globalSearchEl = document.getElementById("globalSearch");
const toggleAiBtn = document.getElementById("toggleAiBtn");
const aiPanelEl = document.getElementById("aiPanel");
const aiFormEl = document.getElementById("aiForm");
const aiInputEl = document.getElementById("aiInput");
const newSessionBtn = document.getElementById("newSessionBtn");
const aiHistoryEl = document.getElementById("aiHistory");
const userMenuBtn = document.getElementById("userMenuBtn");
const userMenuEl = document.getElementById("userMenu");
const userNameEl = document.getElementById("userName");
const addFolderBtn = document.getElementById("addFolderBtn");
const filterAllBtn = document.getElementById("filterAllBtn");
const filterFavBtn = document.getElementById("filterFavBtn");
const uiModalEl = document.getElementById("uiModal");
const uiModalTitleEl = document.getElementById("uiModalTitle");
const uiModalDescEl = document.getElementById("uiModalDesc");
const uiModalInputEl = document.getElementById("uiModalInput");
const uiModalCancelEl = document.getElementById("uiModalCancel");
const uiModalConfirmEl = document.getElementById("uiModalConfirm");
const uiToastEl = document.getElementById("uiToast");
const uiModalIconEl = document.getElementById("uiModalIcon");
const modalState = { onClose: null, mode: null };

renderAll();
bindEvents();

function bindEvents() {
  newNoteBtn.addEventListener("click", createNote);
  saveBtn.addEventListener("click", saveCurrentNote);
  favoriteBtn.addEventListener("click", toggleFavorite);
  globalSearchEl.addEventListener("input", renderTree);
  newSessionBtn.addEventListener("click", startNewSession);
  addFolderBtn.addEventListener("click", createFolder);
  filterAllBtn.addEventListener("click", () => setFolderFilter("all"));
  filterFavBtn.addEventListener("click", () => setFolderFilter("fav"));

  titleEl.addEventListener("input", () => {
    const note = getCurrentNote();
    if (!note) return;
    note.title = titleEl.value || "无标题";
    renderTree();
  });

  editorEl.addEventListener("input", onEditorInput);
  editorEl.addEventListener("keyup", onEditorKeyup);
  editorEl.addEventListener("mouseup", maybeShowSelectionToolbar);
  editorEl.addEventListener("keyup", maybeShowSelectionToolbar);
  document.addEventListener("click", () => {
    hideMenuAndToolbar();
    userMenuEl.classList.add("hidden");
    uiState.openFolderMenuId = null;
    renderTree();
  });
  editorEl.addEventListener("click", (e) => e.stopPropagation());
  slashMenuEl.addEventListener("click", handleSlashInsert);
  userMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    userMenuEl.classList.toggle("hidden");
  });
  userMenuEl.addEventListener("click", onUserSwitch);

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      globalSearchEl.focus();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveCurrentNote();
    }
  });

  selectToolbarEl.addEventListener("click", async (e) => {
    const action = e.target.dataset.action;
    if (!action) return;
    const selectedText = window.getSelection().toString().trim();
    if (!selectedText) return;
    const promptMap = {
      polish: `请润色以下内容，使其专业且简洁：\n${selectedText}`,
      continue: `请基于这段话继续往下写，保持语气一致：\n${selectedText}`,
      summarize: `请将这段内容总结为3-5个要点：\n${selectedText}`,
    };
    const result = await fakeStreamAI(promptMap[action], noteContextMarkdown());
    replaceSelectionWithText(result);
    hideMenuAndToolbar();
  });

  openAiBtn.addEventListener("click", () => {
    aiPanelEl.classList.add("open");
  });

  toggleAiBtn.addEventListener("click", () => {
    aiPanelEl.classList.remove("open");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      aiPanelEl.classList.remove("open");
      if (!uiModalEl.classList.contains("hidden")) closeModal(false);
    }
    if (e.key === "Enter" && !uiModalEl.classList.contains("hidden")) {
      const active = document.activeElement;
      if (active !== uiModalCancelEl) {
        e.preventDefault();
        closeModal(modalState.mode === "confirm" ? true : uiModalInputEl.value.trim());
      }
    }
  });

  uiModalEl.addEventListener("click", (e) => {
    if (e.target === uiModalEl) closeModal(false);
  });

  aiFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const prompt = aiInputEl.value.trim();
    if (!prompt) return;
    addChat("user", prompt);
    aiInputEl.value = "";
    const reply = await askAI(prompt);
    addChat("assistant", reply);
    state.ai_logs.push({
      id: uid(),
      prompt,
      response: reply,
      note_id: selectedNoteId,
    });
    persist();
    renderAIHistory();
  });

  document.querySelectorAll(".ai-tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => runAITool(btn.dataset.aiTool));
  });
  document.querySelectorAll(".ai-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => setAIMode(btn.dataset.aiMode));
  });
}

function onEditorInput() {
  const note = getCurrentNote();
  if (!note) return;
  note.content = editorEl.innerHTML;
  persist();
}

function onEditorKeyup(e) {
  if (e.key === "/") {
    showSlashMenu();
  }
  if (e.key === "[") {
    const text = getTextBeforeCaret(2);
    mentionMode = text === "[[";
    if (mentionMode) showNoteMentionMenu();
  }
}

function renderAll() {
  renderTree();
  renderEditor();
  renderBacklinks();
  renderAIHistory();
}

function renderTree() {
  const q = globalSearchEl.value.trim().toLowerCase();
  folderTreeEl.innerHTML = "";

  state.folders.forEach((folder) => {
    const notes = state.notes.filter(
      (n) =>
        n.folder_id === folder.id &&
        (uiState.folderFilter === "all" || n.is_favorite) &&
        (!q ||
          n.title.toLowerCase().includes(q) ||
          stripHtml(n.content).toLowerCase().includes(q))
    );
    if (q && notes.length === 0) return;

    const wrap = document.createElement("div");
    wrap.className = "tree-folder";
    wrap.dataset.folderId = folder.id;
    wrap.innerHTML = `<div class="folder-title">
      <span class="folder-name" data-toggle-folder="${folder.id}">${escapeHtml(folder.name)}</span>
      <span class="folder-tools">
        <button class="folder-tool" data-menu-folder="${folder.id}" title="更多">⋯</button>
      </span>
    </div>
    ${
      uiState.openFolderMenuId === folder.id
        ? `<div class="folder-menu">
            <button data-action="toggle" data-folder="${folder.id}">${
            uiState.collapsedFolders[folder.id] ? "展开" : "收起"
          }</button>
            <button data-action="new-note" data-folder="${folder.id}">新建笔记</button>
            <button data-action="rename" data-folder="${folder.id}">重命名</button>
            <button data-action="delete" data-folder="${folder.id}">删除</button>
          </div>`
        : ""
    }`;

    wrap.addEventListener("dragover", (e) => {
      e.preventDefault();
      wrap.classList.add("drag-over");
    });
    wrap.addEventListener("dragleave", () => wrap.classList.remove("drag-over"));
    wrap.addEventListener("drop", (e) => {
      e.preventDefault();
      const noteId = e.dataTransfer.getData("text/plain");
      const note = state.notes.find((n) => n.id === noteId);
      if (note) {
        note.folder_id = folder.id;
        persist();
        renderTree();
      }
      wrap.classList.remove("drag-over");
    });

    if (!uiState.collapsedFolders[folder.id]) {
      notes.forEach((note) => {
        const item = document.createElement("div");
        item.className = `note-item ${selectedNoteId === note.id ? "active" : ""}`;
        item.textContent = `${note.is_favorite ? "★ " : ""}${note.title}`;
        item.draggable = true;
        item.addEventListener("dragstart", (e) => {
          e.dataTransfer.setData("text/plain", note.id);
        });
        item.addEventListener("click", () => {
          selectedNoteId = note.id;
          renderAll();
        });
        wrap.appendChild(item);
      });
    }

    folderTreeEl.appendChild(wrap);
  });

  folderTreeEl.querySelectorAll("[data-toggle-folder]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.dataset.toggleFolder;
      uiState.collapsedFolders[id] = !uiState.collapsedFolders[id];
      renderTree();
    });
  });

  folderTreeEl.querySelectorAll("[data-menu-folder]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = el.dataset.menuFolder;
      uiState.openFolderMenuId = uiState.openFolderMenuId === id ? null : id;
      renderTree();
    });
  });

  folderTreeEl.querySelectorAll(".folder-menu button").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = el.dataset.folder;
      const action = el.dataset.action;
      uiState.openFolderMenuId = null;
      if (action === "toggle") {
        uiState.collapsedFolders[id] = !uiState.collapsedFolders[id];
        renderTree();
        return;
      }
      if (action === "new-note") {
        createNote(id);
        return;
      }
      if (action === "rename") {
        renameFolder(id);
        return;
      }
      if (action === "delete") {
        deleteFolder(id);
      }
    });
  });
}

function renderEditor() {
  const note = getCurrentNote();
  if (!note) return;
  titleEl.value = note.title;
  editorEl.innerHTML = note.content;
  favoriteBtn.textContent = note.is_favorite ? "★ 已收藏" : "☆ 收藏";
}

function renderBacklinks() {
  const current = getCurrentNote();
  if (!current) return;
  const token = `[[${current.title}]]`;
  const refs = state.notes.filter((n) => n.id !== current.id && n.content.includes(token));
  backlinksListEl.innerHTML = refs.length
    ? refs.map((r) => `<span class="backlink-chip">${r.title}</span>`).join("")
    : "<span class='backlink-chip'>暂无引用</span>";
}

function createNote(folderIdOverride) {
  const folderId = folderIdOverride || getCurrentNote()?.folder_id || state.folders[0]?.id || null;
  const note = {
    id: uid(),
    title: "新建笔记",
    content: "<p></p>",
    folder_id: folderId,
    is_favorite: false,
    tags: [],
  };
  state.notes.unshift(note);
  selectedNoteId = note.id;
  persist();
  renderAll();
  titleEl.focus();
}

function saveCurrentNote() {
  const note = getCurrentNote();
  if (!note) return;
  note.title = titleEl.value || "无标题";
  note.content = editorEl.innerHTML;
  persist();
  renderTree();
  renderBacklinks();
}

function toggleFavorite() {
  const note = getCurrentNote();
  if (!note) return;
  note.is_favorite = !note.is_favorite;
  persist();
  renderTree();
  renderEditor();
}

function showSlashMenu() {
  const rect = getCaretRect();
  if (!rect) return;
  slashMenuEl.classList.remove("hidden");
  slashMenuEl.style.left = `${rect.left + window.scrollX}px`;
  slashMenuEl.style.top = `${rect.bottom + window.scrollY + 8}px`;
  slashMenuEl.innerHTML = `
    <button data-type="checklist">Checklist</button>
    <button data-type="code">Code Block</button>
    <button data-type="callout">Callout</button>
  `;
}

function showNoteMentionMenu() {
  const rect = getCaretRect();
  if (!rect) return;
  slashMenuEl.classList.remove("hidden");
  slashMenuEl.style.left = `${rect.left + window.scrollX}px`;
  slashMenuEl.style.top = `${rect.bottom + window.scrollY + 8}px`;
  slashMenuEl.innerHTML = state.notes
    .filter((n) => n.id !== selectedNoteId)
    .map((n) => `<button data-mention="${escapeHtml(n.title)}">${escapeHtml(n.title)}</button>`)
    .join("");
}

function handleSlashInsert(e) {
  e.stopPropagation();
  const type = e.target.dataset.type;
  const mentionTitle = e.target.dataset.mention;
  if (mentionTitle) {
    insertTextAtCaret(`[[${mentionTitle}]]`);
    mentionMode = false;
    hideMenuAndToolbar();
    onEditorInput();
    renderBacklinks();
    return;
  }
  if (!type) return;

  if (type === "checklist") {
    insertHtmlAtCaret(`<p class="checklist"><input type="checkbox" /> <span>待办事项</span></p>`);
  }
  if (type === "code") {
    insertHtmlAtCaret(`<pre><code class="language-javascript">// your code here</code></pre>`);
    if (window.hljs) window.hljs.highlightAll();
  }
  if (type === "callout") {
    insertHtmlAtCaret(`<div class="callout">💡 这是一个重点提示块</div>`);
  }
  hideMenuAndToolbar();
  onEditorInput();
}

function maybeShowSelectionToolbar() {
  const selection = window.getSelection();
  const text = selection.toString().trim();
  if (!text || selection.rangeCount === 0) {
    selectToolbarEl.classList.add("hidden");
    return;
  }
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  selectToolbarEl.style.left = `${rect.left + window.scrollX}px`;
  selectToolbarEl.style.top = `${rect.top + window.scrollY - 44}px`;
  selectToolbarEl.classList.remove("hidden");
}

function hideMenuAndToolbar() {
  slashMenuEl.classList.add("hidden");
  selectToolbarEl.classList.add("hidden");
}

async function askAI(prompt) {
  const context = getAIContext();
  return fakeStreamAI(prompt, context);
}

function addChat(role, content) {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.textContent = content;
  aiChatEl.appendChild(el);
  aiChatEl.scrollTop = aiChatEl.scrollHeight;
}

function renderAIHistory() {
  const logs = [...state.ai_logs].reverse().slice(0, 8);
  aiHistoryEl.innerHTML = logs.length
    ? logs
        .map(
          (l) =>
            `<div class="history-item" title="${escapeHtml(l.prompt)}">${escapeHtml(
              l.prompt.slice(0, 28) || "空白问题"
            )}</div>`
        )
        .join("")
    : `<div class="history-item">暂无历史会话</div>`;
}

async function runAITool(tool) {
  const prompts = {
    summary: "请总结当前笔记为 5 条关键点，适合快速复习。",
    outline: "请基于当前笔记生成结构化学习大纲（章节-小节-要点）。",
    quiz: "请根据当前笔记生成 5 道练习题，并给出答案。",
    rewrite: "请将当前笔记改写为更专业、学术化的表达。",
    translate: "请将当前笔记翻译为中英双语对照版本。",
    action: "请提取当前笔记中的可执行行动项，按优先级排序。",
  };
  const prompt = prompts[tool];
  if (!prompt) return;
  setActiveAITool(tool);
  addChat("user", `[快捷功能] ${prompt}`);
  const reply = await askAI(prompt);
  addChat("assistant", reply);
  state.ai_logs.push({ id: uid(), prompt, response: reply, note_id: selectedNoteId });
  persist();
  renderAIHistory();
}

function setAIMode(mode) {
  uiState.aiMode = mode;
  document.querySelectorAll(".ai-mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.aiMode === mode);
  });
  const modeName = {
    clean: "清空上下文",
    current: "仅当前笔记",
    global: "全库检索",
  }[mode];
  showToast(`AI 模式：${modeName}`);
}

function setActiveAITool(tool) {
  uiState.activeAITool = tool;
  document.querySelectorAll(".ai-tool-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.aiTool === tool);
  });
}

function startNewSession() {
  aiChatEl.innerHTML = "";
  aiInputEl.value = "";
  addChat("assistant", "已创建新会话。你可以直接提问当前笔记相关问题。");
}

function onUserSwitch(e) {
  const btn = e.target.closest("button[data-user]");
  if (!btn) return;
  const name = btn.dataset.user;
  userNameEl.textContent = name;
  const avatar = name.slice(0, 1).toUpperCase();
  userMenuBtn.querySelector(".avatar").textContent = avatar;
  userMenuEl.classList.add("hidden");
}

async function createFolder() {
  const name = await openInputModal("新建文件夹", "请输入新文件夹名称", "新建文件夹");
  if (!name) return;
  state.folders.push({ id: uid(), name: name.trim(), parent_id: null });
  persist();
  renderTree();
  showToast("文件夹已创建");
}

async function renameFolder(folderId) {
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return;
  const name = await openInputModal("重命名文件夹", "请输入新的文件夹名称", folder.name);
  if (!name) return;
  folder.name = name.trim();
  persist();
  renderTree();
  showToast("文件夹已重命名");
}

async function deleteFolder(folderId) {
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return;
  const confirmed = await openConfirmModal("删除文件夹", `确定删除「${folder.name}」吗？`);
  if (!confirmed) return;
  const hasNotes = state.notes.some((n) => n.folder_id === folderId);
  if (hasNotes) {
    const target = state.folders.find((f) => f.id !== folderId);
    if (!target) {
      showToast("至少保留一个文件夹，无法删除当前文件夹");
      return;
    }
    state.notes.forEach((n) => {
      if (n.folder_id === folderId) n.folder_id = target.id;
    });
  }
  state.folders = state.folders.filter((f) => f.id !== folderId);
  delete uiState.collapsedFolders[folderId];
  persist();
  renderAll();
  showToast("文件夹已删除");
}

function setFolderFilter(type) {
  uiState.folderFilter = type;
  filterAllBtn.classList.toggle("active", type === "all");
  filterFavBtn.classList.toggle("active", type === "fav");
  renderTree();
}

async function fakeStreamAI(prompt, context) {
  const result = `[System] 你是专业学术助教。\n\n[Context]\n${context.slice(
    0,
    240
  )}\n\n[Answer]\n这是针对你问题的模拟流式回答：\n- 核心观点一\n- 核心观点二\n- 建议下一步实践`;
  let buffer = "";
  for (const ch of result) {
    buffer += ch;
    await wait(5);
  }
  return buffer;
}

function noteContextMarkdown() {
  const n = getCurrentNote();
  if (!n) return "";
  const body = stripHtml(n.content);
  return `# ${n.title}\n\n${body}`;
}

function getAIContext() {
  if (uiState.aiMode === "clean") return "";
  if (uiState.aiMode === "current") return noteContextMarkdown();
  return state.notes
    .map((n) => `# ${n.title}\n${stripHtml(n.content)}`)
    .join("\n\n---\n\n")
    .slice(0, 4000);
}

function getCurrentNote() {
  return state.notes.find((n) => n.id === selectedNoteId);
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (!v) return structuredClone(seed);
    return JSON.parse(v);
  } catch {
    return structuredClone(seed);
  }
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function stripHtml(html) {
  return html.replace(/<[^>]+>/g, "");
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function escapeHtml(s) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getCaretRect() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0).cloneRange();
  range.collapse(true);
  const rect = range.getBoundingClientRect();
  return rect;
}

function getTextBeforeCaret(length) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return "";
  const range = sel.getRangeAt(0).cloneRange();
  range.collapse(true);
  range.setStart(editorEl, 0);
  const text = range.toString();
  return text.slice(-length);
}

function insertTextAtCaret(text) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  sel.deleteFromDocument();
  const range = sel.getRangeAt(0);
  const node = document.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.setEndAfter(node);
  sel.removeAllRanges();
  sel.addRange(range);
}

function insertHtmlAtCaret(html) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  sel.deleteFromDocument();
  const range = sel.getRangeAt(0);
  const temp = document.createElement("div");
  temp.innerHTML = html;
  const frag = document.createDocumentFragment();
  let child;
  while ((child = temp.firstChild)) frag.appendChild(child);
  range.insertNode(frag);
}

function replaceSelectionWithText(text) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  sel.deleteFromDocument();
  sel.getRangeAt(0).insertNode(document.createTextNode(text));
}

function openInputModal(title, desc, defaultValue = "") {
  return new Promise((resolve) => {
    modalState.mode = "input";
    modalState.onClose = resolve;
    uiModalTitleEl.textContent = title;
    uiModalDescEl.textContent = desc;
    uiModalIconEl.textContent = "i";
    uiModalIconEl.classList.remove("danger");
    uiModalConfirmEl.classList.remove("danger");
    uiModalInputEl.classList.remove("hidden");
    uiModalInputEl.value = defaultValue;
    uiModalEl.classList.remove("hidden");
    uiModalInputEl.focus();
    uiModalInputEl.select();
    uiModalConfirmEl.onclick = () => closeModal(uiModalInputEl.value.trim());
    uiModalCancelEl.onclick = () => closeModal("");
  });
}

function openConfirmModal(title, desc) {
  return new Promise((resolve) => {
    modalState.mode = "confirm";
    modalState.onClose = resolve;
    uiModalTitleEl.textContent = title;
    uiModalDescEl.textContent = desc;
    uiModalIconEl.textContent = "!";
    uiModalIconEl.classList.add("danger");
    uiModalConfirmEl.classList.add("danger");
    uiModalInputEl.classList.add("hidden");
    uiModalEl.classList.remove("hidden");
    uiModalConfirmEl.onclick = () => closeModal(true);
    uiModalCancelEl.onclick = () => closeModal(false);
  });
}

function closeModal(value) {
  uiModalEl.classList.add("hidden");
  uiModalConfirmEl.onclick = null;
  uiModalCancelEl.onclick = null;
  const done = modalState.onClose;
  modalState.onClose = null;
  modalState.mode = null;
  if (done) done(value);
}

function showToast(message) {
  uiToastEl.textContent = message;
  uiToastEl.classList.remove("hidden");
  clearTimeout(showToast.tid);
  showToast.tid = setTimeout(() => {
    uiToastEl.classList.add("hidden");
  }, 1800);
}
