(() => {
  const stack = document.querySelector(".zk-stack");
  if (!stack) return;

  const wide = matchMedia("(min-width: 801px)");
  const hoverable = matchMedia("(hover: hover) and (pointer: fine)");
  const OBSCURE_MARGIN = 80;

  const headingSelector = "h1,h2,h3,h4,h5,h6";
  const headingLevel = heading => Number(heading.getAttribute("aria-level") ?? heading.tagName.slice(1));

  function setHeadingLevel(heading, level) {
    const tag = "h" + Math.min(6, Math.max(1, level));
    if (heading.localName !== tag) {
      const replacement = document.createElement(tag);
      for (const attr of heading.attributes) replacement.setAttribute(attr.name, attr.value);
      replacement.append(...heading.childNodes);
      heading.replaceWith(replacement);
      heading = replacement;
    }
    if (level > 6) heading.setAttribute("aria-level", String(level));
    else heading.removeAttribute("aria-level");
  }

  function foldSections(article) {
    const main = article.querySelector("[data-zk-main]");
    const sections = [];
    for (const node of [...main.childNodes]) {
      const isHeading = node instanceof Element && node.matches(headingSelector);
      const embed = node instanceof Element && node.matches("section.block")
        ? node.querySelector(":scope > details[data-embed]") : null;
      const level = isHeading ? headingLevel(node)
        : embed?.hasAttribute("data-zk-section") ? Number(embed.dataset.zkLevel) : null;
      if (level !== null) {
        while (sections.at(-1)?.level >= level) sections.pop();
      }
      const parent = sections.at(-1);
      if (isHeading) {
        const section = document.createElement("section");
        section.className = "block";
        const details = document.createElement("details");
        details.dataset.zkLevel = String(level);
        const summary = document.createElement("summary");
        const header = document.createElement("header");
        const body = document.createElement("div");
        body.className = "mainmatter";
        node.before(section);
        header.append(node);
        summary.append(header);
        details.append(summary, body);
        section.append(details);
        if (parent) parent.body.append(section);
        sections.push({ level, body });
      } else if (parent) {
        if (embed && level === null) {
          const embedLevel = parent.level + 1;
          embed.dataset.zkLevel = String(embedLevel);
          setHeadingLevel(embed.querySelector(headingSelector), embedLevel);
        }
        parent.body.append(node);
      }
    }
  }

  // Prepare sections before taking the canonical snapshots for panes and embeds.
  const cards = new Map();
  const homePane = stack.querySelector(":scope > .zk-pane");
  const homeArticle = homePane?.querySelector(":scope > article");
  if (homeArticle) {
    foldSections(homeArticle);
    cards.set("home", homeArticle.cloneNode(true));
  }
  for (const template of document.querySelectorAll("template[data-id]")) {
    const article = template.content.firstElementChild;
    if (article) {
      foldSections(article);
      cards.set(template.dataset.id, article);
    }
  }

  // Manifest emitted by lit_reader.ml for search, titles and metadata.
  const manifestEl = document.getElementById("zk-manifest");
  const manifest = manifestEl ? JSON.parse(manifestEl.textContent || "[]") : [];
  const proseEntries = new Map();
  for (const entry of manifest) {
    if (entry.kind === "card") proseEntries.set(entry.id, entry);
  }

  const panes = () => [...stack.querySelectorAll(":scope > .zk-pane")];
  const spineWidth = () =>
    parseFloat(getComputedStyle(stack).getPropertyValue("--zk-spine")) || 40;

  function titleOf(id, fallbackPane) {
    const entry = proseEntries.get(id);
    if (entry?.title) return entry.title;
    const h1 = fallbackPane?.querySelector("article h1");
    if (!h1) return id;
    const clone = h1.cloneNode(true);
    clone.querySelectorAll(".slug").forEach(el => el.remove());
    return clone.textContent.trim() || id;
  }

  // ---- Stack layout & Andy Matuschak geometry ------------------------------

  function focusPane(pane, smooth = true) {
    if (!pane || !wide.matches) return;
    const all = panes();
    const i = all.indexOf(pane);
    if (i < 0) return;
    const spine = spineWidth();
    const start = all.slice(0, i).reduce((sum, p) => sum + p.offsetWidth, 0);
    const lo = start + pane.offsetWidth + (all.length - 1 - i) * spine - stack.clientWidth;
    const hi = start - i * spine;
    const left = Math.max(Math.min(stack.scrollLeft, hi), Math.min(lo, hi));
    stack.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
  }

  function layout() {
    const all = panes();
    all.forEach((pane, i) => {
      pane.style.setProperty("--i", String(i));
      pane.style.setProperty("--n", String(all.length));
    });
    const spine = spineWidth();
    const edge = stack.getBoundingClientRect().right;
    const lefts = all.map(p => p.getBoundingClientRect().left);
    all.forEach((pane, i) => {
      const visible = (lefts[i + 1] ?? edge) - lefts[i];
      const covering = wide.matches && i > 0 && lefts[i] < lefts[i - 1] + all[i - 1].offsetWidth - 1;
      const obscured = wide.matches && visible < spine + OBSCURE_MARGIN;
      pane.classList.toggle("is-obscured", obscured);
      pane.classList.toggle("is-overlay", wide.matches && (covering || (obscured && i > 0)));
      const article = pane.querySelector(":scope > article");
      if (article) article.inert = obscured;
      const btn = pane.querySelector(":scope > .zk-spine");
      if (btn) btn.tabIndex = obscured ? 0 : -1;
    });
  }

  const paneRailCleanups = new WeakMap();
  let stackRail;

  function decorate(pane) {
    if (pane.querySelector(":scope > .zk-spine")) return;
    const spine = document.createElement("button");
    spine.className = "zk-spine";
    spine.type = "button";
    spine.tabIndex = -1;
    spine.textContent = titleOf(pane.dataset.node || "", pane);
    spine.addEventListener("click", () => focusPane(pane));
    pane.prepend(spine);
    attachPaneRail(pane, spine);
  }

  function reveal(pane) {
    requestAnimationFrame(() => requestAnimationFrame(() => pane.classList.remove("is-hidden")));
  }

  let highlightTimer;
  function revealBlock(pane, blockId) {
    if (!pane || !blockId) return;
    const detail = pane.querySelector(`details[data-block="${CSS.escape(blockId)}"]:not([data-zk-main-copy] *)`);
    if (!detail) return;
    for (let section = detail; section; section = section.parentElement.closest("details")) {
      section.open = true;
    }
    pane.querySelectorAll("details.is-target-block").forEach(el => el.classList.remove("is-target-block"));
    detail.classList.add("is-target-block");
    requestAnimationFrame(() => detail.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    clearTimeout(highlightTimer);
    highlightTimer = window.setTimeout(() => detail.classList.remove("is-target-block"), 2200);
  }

  function makePane(id, animate = true) {
    const pane = document.createElement("section");
    pane.className = animate ? "zk-pane is-hidden" : "zk-pane";
    pane.dataset.node = id;
    const source = cards.get(id);
    if (source) pane.append(source.cloneNode(true));
    decorate(pane);
    return pane;
  }

  function findPane(id) {
    return panes().find(p => p.dataset.node === id);
  }

  function buildHash(path, block) {
    const parts = [];
    if (path.length > 0) parts.push("stack=" + path.map(encodeURIComponent).join(","));
    if (block) parts.push("block=" + encodeURIComponent(block));
    return parts.length ? "#" + parts.join("&") : "#";
  }

  function openCard(id, { originPane, block } = {}) {
    if (!cards.has(id)) return;
    const all = panes();
    const existing = findPane(id);
    if (wide.matches && existing) {
      focusPane(existing);
      if (block) revealBlock(existing, block);
      return;
    }
    let path;
    if (id === "home") {
      path = [];
    } else if (existing) {
      path = all.slice(1, all.indexOf(existing) + 1).map(p => p.dataset.node);
    } else {
      const after = originPane ? all.indexOf(originPane) : all.length - 1;
      const prefix = all.slice(1, Math.max(0, after) + 1).map(p => p.dataset.node);
      path = [...prefix, id];
    }
    const nextHash = buildHash(path, block);
    if (location.hash === nextHash || (nextHash === "#" && location.hash === "")) {
      restore(false);
    } else {
      location.hash = nextHash;
    }
  }

  function restore(initial = false) {
    const route = new URLSearchParams(location.hash.slice(1));
    const stackIds = (route.get("stack") || "")
      .split(",")
      .map(s => s.trim())
      .filter(id => id && id !== "home" && cards.has(id));
    const wanted = ["home", ...new Set(stackIds)];
    const current = panes();
    let keep = 1;
    while (keep < wanted.length && current[keep]?.dataset.node === wanted[keep]) keep++;
    current.slice(keep).forEach(p => {
      paneRailCleanups.get(p)?.();
      paneRailCleanups.delete(p);
      p.remove();
    });
    const added = [];
    for (const id of wanted.slice(keep)) {
      const pane = makePane(id, !initial);
      stack.append(pane);
      if (!initial) added.push(pane);
    }
    layout();
    stackRail?.scheduleSync();
    added.forEach(reveal);
    const last = stack.lastElementChild;
    focusPane(last, !initial);
    if (initial) {
      layout();
      stackRail?.scheduleSync();
    }
    if (!wide.matches) window.scrollTo(0, 0);
    const block = route.get("block");
    if (block) revealBlock(last, block);
  }

  // ---- Lazy expansion of embedded & backmatter cards (includes.ts) ---------

  function expandInclude(details) {
    if (!details.open || details.dataset.includeState) return;
    const id = details.dataset.embed;
    if (!id || !cards.has(id)) return;

    // Cycle check against true ancestors (skip this embed's own wrapper section).
    const ownWrapper = details.closest("section.block[data-zk-node]");
    let cyclic = false;
    for (let parent = ownWrapper?.parentElement ?? details.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement && !parent.open) return;
      if (parent.dataset.zkNode === id || parent.dataset.embed === id) {
        cyclic = true;
        break;
      }
    }

    if (cyclic) {
      const box = document.createElement("div");
      box.setAttribute("data-zk-main-copy", "");
      const p = document.createElement("p");
      const a = document.createElement("a");
      a.href = id === "home" ? "#" : "#stack=" + encodeURIComponent(id);
      a.dataset.card = id;
      a.textContent = `打开卡片 [${id}]`;
      p.append(a);
      box.append(p);
      details.append(box);
      details.dataset.includeState = "cycle";
      return;
    }

    const canonical = cards.get(id);
    const sourceMain = canonical?.querySelector("[data-zk-main]");
    if (!sourceMain) return;
    const main = sourceMain.cloneNode(true);
    const delta = Number(details.dataset.zkLevel || 2) - 1;
    if (delta !== 0) {
      for (const heading of main.querySelectorAll(headingSelector)) {
        setHeadingLevel(heading, headingLevel(heading) + delta);
      }
      for (const child of main.querySelectorAll("[data-zk-level]")) {
        child.dataset.zkLevel = String(Number(child.dataset.zkLevel) + delta);
      }
    }
    main.removeAttribute("data-zk-main");
    main.setAttribute("data-zk-main-copy", "");
    details.append(main);
    details.dataset.includeState = "ready";
  }

  document.addEventListener("toggle", event => {
    const target = event.target;
    if (target instanceof HTMLDetailsElement && target.open && target.matches("details[data-embed]")) {
      expandInclude(target);
    }
  }, true);

  // ---- Hover previews & about metadata (reading.ts + meta.ts) --------------

  function readMeta(id) {
    return proseEntries.get(id) || null;
  }

  function makeNoteLink(id) {
    const span = document.createElement("span");
    span.className = "zk-link";
    span.dataset.zkTarget = id;
    const a = document.createElement("a");
    a.href = id === "home" ? "#" : "#stack=" + encodeURIComponent(id);
    a.dataset.card = id;
    a.textContent = proseEntries.get(id)?.title || id;
    span.append(a);
    return span;
  }

  function buildAboutPreview(id) {
    const record = readMeta(id);
    if (!record) return null;
    const list = document.createElement("dl");
    list.className = "zk-about";
    const row = (term, node) => {
      if (!node) return;
      const dt = document.createElement("dt");
      dt.textContent = term;
      const dd = document.createElement("dd");
      dd.append(node);
      list.append(dt, dd);
    };
    const idCode = document.createElement("code");
    idCode.textContent = record.id;
    row("id", idCode);
    if (Array.isArray(record.targets) && record.targets.length > 0) {
      const frag = document.createDocumentFragment();
      record.targets.forEach((t, i) => {
        if (i > 0) frag.append(", ");
        const c = document.createElement("code");
        c.textContent = t;
        frag.append(c);
      });
      row("targets", frag);
    }
    if (record.chunks > 0) {
      row("chunks", document.createTextNode(String(record.chunks)));
    }
    if (Array.isArray(record.context) && record.context.length > 0) {
      const frag = document.createDocumentFragment();
      record.context.forEach((cid, i) => {
        if (i > 0) frag.append(", ");
        frag.append(makeNoteLink(cid));
      });
      row("context", frag);
    }
    row("backlinks", document.createTextNode(String(record.backlinks?.length ?? 0)));
    row("links", document.createTextNode(String(record.links?.length ?? 0)));
    return list;
  }

  function buildBlockPreview(cardId, blockId) {
    const article = cards.get(cardId);
    const chunk = article?.querySelector(`details[data-block="${CSS.escape(blockId)}"]`);
    if (!chunk) return null;
    const clone = chunk.cloneNode(true);
    clone.open = true;
    return clone;
  }

  function buildCardPreview(cardId) {
    const article = cards.get(cardId);
    const section = article?.querySelector("section[data-zk-node]");
    if (!section) return null;
    const clone = section.cloneNode(true);
    clone.querySelectorAll("script[data-zk-meta], footer").forEach(el => el.remove());
    const outer = clone.querySelector(":scope > details");
    if (outer) outer.open = true;
    return clone;
  }

  function initPreview() {
    const popover = document.createElement("aside");
    popover.className = "zk-preview";
    popover.hidden = true;
    document.body.append(popover);

    let session;

    const paneSource = target => {
      if (!(target instanceof Element) || !target.closest(".zk-pane")) return undefined;
      const link = target.closest("a[data-card]");
      if (!link) return undefined;
      const cardId = link.dataset.card;
      if (!cardId || !cards.has(cardId)) return undefined;
      const blockId = link.dataset.block;
      const wrapper = link.closest("[data-zk-target]");
      const explicitSource = wrapper?.dataset.zkSource;
      const enclosingNode = link.closest("[data-zk-node]")?.dataset.zkNode;
      const isSelf = !blockId && (explicitSource === cardId || (!explicitSource && enclosingNode === cardId));
      return {
        element: link,
        load: () => {
          if (blockId) return buildBlockPreview(cardId, blockId);
          if (isSelf) return buildAboutPreview(cardId);
          return buildCardPreview(cardId);
        },
      };
    };

    const inPopover = target => target instanceof Node && !popover.hidden && popover.contains(target);
    const clearTimers = active => {
      clearTimeout(active.showTimer);
      clearTimeout(active.leaveTimer);
    };
    const end = () => {
      if (session) clearTimers(session);
      session = undefined;
      popover.hidden = true;
    };
    const cancel = () => {
      if (!session) return;
      clearTimers(session);
      session.phase = "cancelled";
      popover.hidden = true;
    };
    const place = link => {
      const box = link.getBoundingClientRect();
      const width = Math.min(popover.offsetWidth, innerWidth - 16);
      popover.style.left = `${Math.max(8, Math.min(box.left, innerWidth - width - 8))}px`;
      const below = innerHeight - box.bottom > popover.offsetHeight + 12 || box.top < innerHeight / 2;
      popover.style.top = below ? `${box.bottom + 6}px` : "";
      popover.style.bottom = below ? "" : `${innerHeight - box.top + 6}px`;
    };
    const begin = source => {
      end();
      const active = {
        source,
        origin: source.element.closest(".zk-pane"),
        phase: "waiting",
      };
      session = active;
      active.showTimer = window.setTimeout(() => {
        if (session !== active || session.phase !== "waiting") return;
        const preview = source.load();
        if (!preview || !source.element.isConnected) { end(); return; }
        popover.replaceChildren(preview);
        active.phase = "visible";
        popover.hidden = false;
        popover.scrollTop = 0;
        place(source.element);
      }, 350);
    };

    document.addEventListener("mouseover", event => {
      if (!hoverable.matches) return;
      if (inPopover(event.target)) {
        if (session) clearTimeout(session.leaveTimer);
        return;
      }
      const source = paneSource(event.target);
      if (!source) return;
      if (session?.source.element === source.element) {
        clearTimeout(session.leaveTimer);
        return;
      }
      begin(source);
    });

    document.addEventListener("mouseout", event => {
      const active = session;
      if (!active) return;
      const fromSource = paneSource(event.target)?.element === active.source.element;
      if (!fromSource && !inPopover(event.target)) return;
      if (paneSource(event.relatedTarget)?.element === active.source.element || inPopover(event.relatedTarget)) return;
      if (active.phase !== "visible") { end(); return; }
      clearTimeout(active.leaveTimer);
      active.leaveTimer = window.setTimeout(() => {
        if (session === active) end();
      }, 180);
    });

    popover.addEventListener("click", event => {
      const link = event.target.closest("a[data-card]");
      const origin = session?.origin;
      end();
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openCard(link.dataset.card, { originPane: origin, block: link.dataset.block });
    });

    document.addEventListener("click", event => {
      if (!session || inPopover(event.target)) return;
      const onSource = paneSource(event.target)?.element === session.source.element;
      if (onSource) cancel();
      else end();
    }, true);

    window.addEventListener("blur", end);
    document.addEventListener("visibilitychange", () => { if (document.hidden) end(); });
    hoverable.addEventListener("change", () => { if (!hoverable.matches) end(); });
  }

  // ---- Search palette (⌘K / Ctrl+K / `/`) ----------------------------------

  function initPalette() {
    const dialog = document.querySelector(".zk-palette");
    if (!dialog) return;
    const input = dialog.querySelector("input");
    const list = dialog.querySelector("ul");
    let results = [];
    let selected = 0;

    const fold = text => String(text || "").normalize("NFKD").toLowerCase();

    const render = () => {
      const terms = fold(input.value).split(/\s+/).filter(Boolean);
      if (terms.length === 0) {
        results = manifest.filter(e => e.kind === "card").slice(0, 50);
      } else {
        const cardMatches = [];
        const chunkMatches = [];
        for (const entry of manifest) {
          const hay = fold(`${entry.title} ${entry.id} ${entry.target || ""} ${entry.card || ""}`);
          if (!terms.every(t => hay.includes(t))) continue;
          if (entry.kind === "card") cardMatches.push(entry);
          else chunkMatches.push(entry);
        }
        results = [...cardMatches, ...chunkMatches].slice(0, 50);
      }
      selected = Math.min(selected, Math.max(0, results.length - 1));
      if (results.length === 0) {
        const empty = document.createElement("li");
        empty.className = "empty";
        empty.textContent = "无匹配卡片或代码块";
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...results.map((entry, i) => {
        const item = document.createElement("li");
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(i === selected));
        const titleSpan = document.createElement("span");
        titleSpan.className = "title";
        titleSpan.textContent = entry.title;
        const idSpan = document.createElement("span");
        idSpan.className = "id";
        idSpan.textContent = entry.kind === "chunk" ? (entry.target || entry.id) : entry.id;
        item.append(titleSpan, idSpan);
        item.addEventListener("mousemove", () => { if (selected !== i) { selected = i; mark(); } });
        item.addEventListener("click", () => choose(entry));
        return item;
      }));
    };

    const mark = () => {
      [...list.children].forEach((item, i) => {
        item.setAttribute("aria-selected", String(i === selected));
        if (i === selected) item.scrollIntoView({ block: "nearest" });
      });
    };

    const choose = entry => {
      dialog.close();
      openCard(entry.card || entry.id, { block: entry.block || undefined });
    };

    const show = () => {
      input.value = "";
      selected = 0;
      render();
      dialog.showModal();
      input.focus();
    };

    input.addEventListener("input", () => { selected = 0; render(); });
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (results.length === 0) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        selected = (selected + step + results.length) % results.length;
        mark();
      } else if (event.key === "Enter" && results[selected]) {
        event.preventDefault();
        choose(results[selected]);
      }
    });
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    document.querySelector(".zk-search")?.addEventListener("click", show);
    document.addEventListener("keydown", event => {
      const typing = event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]");
      if ((event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        dialog.open ? dialog.close() : show();
      }
    });
  }

  // ---- Custom archival letterpress scroll rails ----------------------------

  const MIN_THUMB = 28;
  const SCROLL_HIDE_MS = 900;
  const EDGE_PROXIMITY_Y = 40;
  const EDGE_PROXIMITY_X = 44;

  function createScrollRail({ scroller, axis, withTicks = false }) {
    const isX = axis === "x";
    const rail = document.createElement("div");
    rail.className = `zk-rail zk-rail-${axis}`;
    rail.setAttribute("aria-hidden", "true");

    const hit = document.createElement("div");
    hit.className = "zk-rail-hit";

    const track = document.createElement("div");
    track.className = "zk-rail-track";

    let ticksEl = null;
    if (withTicks) {
      ticksEl = document.createElement("div");
      ticksEl.className = "zk-rail-ticks";
      track.append(ticksEl);
    }

    const thumb = document.createElement("div");
    thumb.className = "zk-rail-thumb";
    track.append(thumb);
    hit.append(track);
    rail.append(hit);

    let raf = 0;
    let hideTimer = 0;
    let dragging = false;
    let dragPointerId = -1;
    let dragStartCoord = 0;
    let dragStartThumb = 0;
    let thumbPos = 0;
    let thumbSize = 0;
    let trackLen = 0;
    let maxScroll = 0;
    let lastTicksKey = "";

    const syncTicks = () => {
      if (!ticksEl) return;
      const all = panes();
      if (all.length <= 1) {
        if (lastTicksKey !== "") {
          lastTicksKey = "";
          ticksEl.replaceChildren();
        }
        return;
      }
      const widths = all.map(p => p.offsetWidth);
      const key = widths.join(",");
      if (key === lastTicksKey) return;
      lastTicksKey = key;
      const total = widths.reduce((sum, w) => sum + w, 0);
      if (total <= 0) {
        ticksEl.replaceChildren();
        return;
      }
      let offset = 0;
      const marks = [];
      for (let i = 0; i < widths.length - 1; i++) {
        offset += widths[i];
        const tick = document.createElement("span");
        tick.className = "zk-rail-tick";
        tick.style.left = `${(offset / total) * 100}%`;
        marks.push(tick);
      }
      ticksEl.replaceChildren(...marks);
    };

    const sync = () => {
      raf = 0;
      if (!wide.matches) {
        rail.classList.remove("is-overflow", "is-scrolling", "is-near");
        return;
      }
      const client = isX ? scroller.clientWidth : scroller.clientHeight;
      const total = isX ? scroller.scrollWidth : scroller.scrollHeight;
      const scroll = isX ? scroller.scrollLeft : scroller.scrollTop;
      if (!isX) {
        trackLen = Math.max(0, client - 28);
        rail.style.setProperty("--zk-rail-h", `${trackLen}px`);
      } else {
        trackLen = Math.max(0, track.clientWidth);
      }
      maxScroll = Math.max(0, total - client);
      const overflow = maxScroll > 1 && trackLen > 0;
      rail.classList.toggle("is-overflow", overflow);
      if (!overflow) {
        if (!dragging) rail.classList.remove("is-scrolling", "is-near");
        return;
      }
      thumbSize = Math.min(trackLen, Math.max(MIN_THUMB, (client / total) * trackLen));
      const maxTravel = Math.max(0, trackLen - thumbSize);
      thumbPos = maxScroll > 0 ? (scroll / maxScroll) * maxTravel : 0;
      thumb.style.setProperty("--zk-size", `${thumbSize.toFixed(2)}px`);
      thumb.style.setProperty("--zk-pos", `${thumbPos.toFixed(2)}px`);
      if (withTicks) syncTicks();
    };

    const scheduleSync = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };

    const bumpScrollVisible = () => {
      rail.classList.add("is-scrolling");
      clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (!dragging) rail.classList.remove("is-scrolling");
      }, SCROLL_HIDE_MS);
    };

    const onScroll = () => {
      scheduleSync();
      const client = isX ? scroller.clientWidth : scroller.clientHeight;
      const total = isX ? scroller.scrollWidth : scroller.scrollHeight;
      if (wide.matches && total - client > 1) bumpScrollVisible();
    };

    const applyThumbPos = nextThumb => {
      const maxTravel = Math.max(0, trackLen - thumbSize);
      const clamped = Math.max(0, Math.min(maxTravel, nextThumb));
      const target = maxTravel > 0 ? (clamped / maxTravel) * maxScroll : 0;
      if (isX) scroller.scrollLeft = target;
      else scroller.scrollTop = target;
    };

    const onPointerDown = event => {
      if (event.button !== 0 || !rail.classList.contains("is-overflow")) return;
      event.preventDefault();
      sync();
      if (maxScroll <= 1 || trackLen <= 0) return;
      const rect = track.getBoundingClientRect();
      const coord = isX ? event.clientX : event.clientY;
      const local = coord - (isX ? rect.left : rect.top);
      const maxTravel = Math.max(0, trackLen - thumbSize);
      if (local >= thumbPos - 2 && local <= thumbPos + thumbSize + 2) {
        dragStartThumb = thumbPos;
      } else {
        dragStartThumb = Math.max(0, Math.min(maxTravel, local - thumbSize / 2));
        applyThumbPos(dragStartThumb);
        sync();
      }
      dragStartCoord = coord;
      dragging = true;
      dragPointerId = event.pointerId;
      clearTimeout(hideTimer);
      rail.classList.add("is-dragging");
      document.documentElement.classList.add("zk-rail-dragging");
      hit.setPointerCapture(event.pointerId);
    };

    const onPointerMove = event => {
      if (!dragging || event.pointerId !== dragPointerId) return;
      const coord = isX ? event.clientX : event.clientY;
      applyThumbPos(dragStartThumb + (coord - dragStartCoord));
    };

    const endDrag = event => {
      if (!dragging || (event && event.pointerId !== dragPointerId)) return;
      dragging = false;
      const pid = dragPointerId;
      dragPointerId = -1;
      rail.classList.remove("is-dragging");
      document.documentElement.classList.remove("zk-rail-dragging");
      try {
        if (pid >= 0 && hit.hasPointerCapture(pid)) hit.releasePointerCapture(pid);
      } catch {}
      bumpScrollVisible();
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    hit.addEventListener("pointerdown", onPointerDown);
    hit.addEventListener("pointermove", onPointerMove);
    hit.addEventListener("pointerup", endDrag);
    hit.addEventListener("pointercancel", endDrag);

    const destroy = () => {
      if (dragging) endDrag();
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(hideTimer);
      scroller.removeEventListener("scroll", onScroll);
      rail.remove();
    };

    return { rail, sync, scheduleSync, destroy };
  }

  function attachPaneRail(pane, afterEl) {
    if (pane.querySelector(":scope > .zk-rail-y")) return;
    const ctrl = createScrollRail({ scroller: pane, axis: "y" });
    if (afterEl) afterEl.after(ctrl.rail);
    else pane.prepend(ctrl.rail);

    const onPaneMove = event => {
      if (event.pointerType !== "mouse" || !wide.matches || pane.classList.contains("is-obscured")) {
        ctrl.rail.classList.remove("is-near");
        return;
      }
      const dist = pane.getBoundingClientRect().right - event.clientX;
      ctrl.rail.classList.toggle("is-near", dist >= 0 && dist <= EDGE_PROXIMITY_Y);
    };
    const onPaneLeave = () => ctrl.rail.classList.remove("is-near");

    pane.addEventListener("pointermove", onPaneMove, { passive: true });
    pane.addEventListener("pointerleave", onPaneLeave);

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(ctrl.scheduleSync);
      ro.observe(pane);
      const article = pane.querySelector(":scope > article");
      if (article) ro.observe(article);
    }

    ctrl.scheduleSync();
    paneRailCleanups.set(pane, () => {
      ro?.disconnect();
      pane.removeEventListener("pointermove", onPaneMove);
      pane.removeEventListener("pointerleave", onPaneLeave);
      ctrl.destroy();
    });
  }

  function initStackRail() {
    const ctrl = createScrollRail({ scroller: stack, axis: "x", withTicks: true });
    document.body.append(ctrl.rail);

    const onWindowMove = event => {
      if (event.pointerType !== "mouse" || !wide.matches) {
        ctrl.rail.classList.remove("is-near");
        return;
      }
      const inOverlay = event.target instanceof Element && event.target.closest(".zk-palette, .zk-preview");
      const near = !inOverlay && window.innerHeight - event.clientY <= EDGE_PROXIMITY_X;
      ctrl.rail.classList.toggle("is-near", near);
    };
    const clearNear = () => ctrl.rail.classList.remove("is-near");

    window.addEventListener("pointermove", onWindowMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", clearNear);
    window.addEventListener("blur", clearNear);

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(ctrl.scheduleSync);
      ro.observe(stack);
    }

    ctrl.scheduleSync();
    return ctrl;
  }

  // ---- Wire up stack clicks, spine hover destination & top bar -------------

  stack.addEventListener("click", event => {
    const link = event.target.closest("a[data-card]");
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openCard(link.dataset.card, {
      originPane: link.closest(".zk-pane"),
      block: link.dataset.block || undefined,
    });
  });

  stack.addEventListener("mouseover", event => {
    const link = event.target.closest("a[data-card]");
    if (link) findPane(link.dataset.card)?.classList.add("is-destination");
  });
  stack.addEventListener("mouseout", event => {
    const link = event.target.closest("a[data-card]");
    if (link) findPane(link.dataset.card)?.classList.remove("is-destination");
  });

  document.querySelector(".zk-home")?.addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash && location.hash !== "#") location.hash = "#";
    else focusPane(panes()[0]);
  });

  stackRail = initStackRail();
  if (homePane) decorate(homePane);
  stack.addEventListener("scroll", () => requestAnimationFrame(layout), { passive: true });
  window.addEventListener("resize", () => { layout(); stackRail?.scheduleSync(); });
  wide.addEventListener("change", () => { layout(); stackRail?.scheduleSync(); });
  window.addEventListener("hashchange", () => restore(false));

  initPreview();
  initPalette();
  restore(true);
})();
