import { state } from "./helpers.mjs";
import { addKeyListener, listenerHandlers } from "./keyboard.mjs";

export function setupHints() {
    try {
        ChromeUtils.registerWindowActor("ZenVimHints", {
            parent: { esModuleURI: new URL("hintsParent.sys.mjs", import.meta.url).href },
            child: { esModuleURI: new URL("hintsChild.sys.mjs", import.meta.url).href },
            messageManagerGroups: ["browsers"],
            safeForUntrustedWebProcess: true,
        });
    } catch (err) {
        console.log(err);
    };
}

function getActor() {
    return gBrowser.selectedBrowser.browsingContext.currentWindowGlobal.getActor("ZenVimHints");
}

function renderHint(id, rect) {
    const hint = document.createElement("span");
    hint.textContent = id;
    hint.id = `zv-hint-${id}`;
    hint.className = "zv-hint";
    const offset = gBrowser.selectedBrowser.getBoundingClientRect();
    hint.style.left = `${offset.left + rect.left}px`;
    hint.style.top = `${offset.top + rect.top}px`;
    document.body.append(hint);
    return hint;
}

function highlightHint(hint, l) {
    // <span> <span.highlighted /> rest </span>
    const text = hint.textContent;
    hint.querySelector(".highlighted")?.remove();
    const highlighted = document.createElement("span");
    highlighted.className = "highlighted";
    highlighted.textContent = text.slice(0, l);
    hint.textContent = text.slice(l);
    hint.prepend(highlighted);
    return false;
}

export async function displayHints(fn = () => { }) {
    const map = await getActor().sendQuery("getHintableElements");
    for (const [id, value] of Object.entries(map)) {
        renderHint(id, value.rect);
    }
    const input = document.createElement("input");
    input.className = "hint-input";
    document.body.append(input);
    state.focus = "hints";
    input.focus();
    const onInput = () => {
        const value = input.value.toUpperCase();
        const hints = document.querySelectorAll(".zv-hint.d-none");
        hints.forEach((hint) => hint.classList.remove("d-none"));
        const highlighted = document.querySelectorAll(`[id^='zv-hint-${value}']`);
        const notHighlighted = document.querySelectorAll(`.zv-hint:not([id^='zv-hint-${value}'])`);
        if (!highlighted.length) {
            hideHints();
            return;
        }
        if (highlighted.length === 1 && highlighted[0].id === `zv-hint-${value}`) {
            hideHints();
            fn(map[value].url);
            return;
        }
        highlighted.forEach((hint) => highlightHint(hint, value.length));
        notHighlighted.forEach((hint) => hint.classList.add("d-none"));
    }
    input.addEventListener("input", onInput);
    input.addEventListener("blur", hideHints);
    addKeyListener("hints", "escape", hideHints);
    document.addEventListener("child_scroll", hideHints, { once: true });
}

function hideHints() {
    if (state.focus !== "hints") return;
    document.querySelectorAll(".zv-hint").forEach((hint) => hint.remove());
    listenerHandlers.hints = {};
    state.focus = "tab";
    gBrowser.selectedBrowser.focus();
    document.querySelector(".hint-input")?.remove();
}

