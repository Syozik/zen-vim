import {
    addCommand,
    COMMANDS_OVERRIDE_KEY,
    commandsList,
    getCommandOverrides,
    modifyCommand,
} from "./cmd_palette.mjs";
import { createDialog } from "./dialog.mjs";
import { h, state } from "./helpers.mjs";
import {
    addKeyListener,
    getKeyOverrides,
    KEYS_OVERRIDE_KEY,
    listenerHandlers,
    replaceKeyListener,
} from "./keyboard.mjs";

export function setupSettings() {
    addCommand("zv-shortcuts", {
        string: "Zen-Vim shortcuts: edit",
        fn: addShortcutsDialog,
    });
    return true;
}

function createInput(el) {
    if (el.querySelector("input")) return;
    const input = document.createElement("input");
    const saveBtn = el.closest(".zv-shortcuts").querySelector(".save-btn");
    const originalText = el.textContent;
    el.textContent = "";
    input.value = originalText;

    const prevFocus = state.focus;
    state.focus = "shortcut-input";

    el.append(input);
    input.focus();

    input.addEventListener("input", () => {
        if (saveBtn.classList.contains("disabled") && input.value !== originalText) {
            saveBtn.classList.remove("disabled");
        }
    });

    const exit = () => {
        input.remove();
        state.focus = prevFocus;
    };

    const save = () => {
        el.textContent = input.value;
        el.classList.add("zv-dirty");
        exit();
    };

    addKeyListener("shortcut-input", "enter", save);
    input.addEventListener("blur", save);

    addKeyListener("shortcut-input", "escape", () => {
        el.textContent = originalText;
        exit();
        if (!el.closest(".zv-shortcuts").querySelector(".zv-dirty")) {
            saveBtn.classList.add("disabled");
        }
    });
}

function renderShortcut(entry) {
    const [id, cmd, isCommand] = entry;

    const string = h("td", { className: "string", textContent: cmd.string });
    string.addEventListener("click", () => createInput(string));

    const shortcut = h("td", { className: "shortcut", textContent: cmd.shortcut });
    shortcut.addEventListener("click", () => createInput(shortcut));

    return h("tr", { className: `entry ${isCommand ? "command" : ""}`, id }, string, shortcut);
}

function sort(list) {
    return list.sort((a, b) => a[1].string > b[1].string);
}

function createBody(title, list) {
    const body = document.createElement("tbody");

    const titleTr = document.createElement("tr");
    titleTr.className = "title-row";
    const titleTh = document.createElement("th");
    titleTh.setAttribute("colspan", 2);
    titleTh.setAttribute("scope", "colgroup");
    titleTh.textContent = title;
    titleTr.append(titleTh);
    body.append(titleTr);

    list.forEach((entry) => body.append(renderShortcut(entry)));
    return body;
}

function addShortcutsDialog() {
    const { dialog, exitDialog } = createDialog();
    dialog.classList.add("zv-shortcuts");
    const save = h("button", { className: "save-btn disabled", textContent: "Save" });
    const close = h("button", { className: "close-btn", textContent: "✕", title: "Close" });

    save.addEventListener("click", async () => {
        const dirtyCells = dialog.querySelectorAll(".zv-dirty");
        if (!dirtyCells) return;
        const commandOverrides = await getCommandOverrides();
        const shortcutOverrides = await getKeyOverrides();

        for (const dirtyCell of dirtyCells) {
            const entry = dirtyCell.closest(".entry");
            const isCommand = entry.classList.contains("command");
            const overrides = isCommand ? commandOverrides : shortcutOverrides;
            const id = entry.id;
            overrides[id] = overrides[id] ?? {};
            const newValue = dirtyCell.textContent;

            const [focus] = id.split("::");
            const listeners = listenerHandlers[focus] ?? {};
            const key = Object.keys(listeners).find((k) => listeners[k].id === id);
            if (dirtyCell.matches(".shortcut")) {
                Object.assign(overrides[id], { shortcut: newValue });
                if (isCommand) modifyCommand(id, { shortcut: newValue });
                else replaceKeyListener(focus, key, { newKey: newValue });
            } else {
                Object.assign(overrides[id], { string: newValue });
                if (isCommand) modifyCommand(id, { string: newValue });
                else replaceKeyListener(focus, key, { newString: newValue });
            }
        }
        SessionStore.setCustomGlobalValue(COMMANDS_OVERRIDE_KEY, JSON.stringify(commandOverrides));
        SessionStore.setCustomGlobalValue(KEYS_OVERRIDE_KEY, JSON.stringify(shortcutOverrides));
        exitDialog();
    });
    close.addEventListener("click", exitDialog);

    const title = h("span", { className: "title", textContent: "Shortcuts" });
    dialog.append(h("div", { className: "header" }, title, save, close));

    const table = document.createElement("table");
    table.className = "content";
    dialog.append(table);

    const head = document.createElement("thead");
    table.append(head);

    const row = document.createElement("tr");
    const commandString = document.createElement("th");
    commandString.textContent = "Command";
    const commandShortcut = document.createElement("th");
    commandShortcut.textContent = "Shortcut";
    row.append(commandString);
    row.append(commandShortcut);
    head.append(row);

    const list = [];
    for (const [id, cmd] of Object.entries(commandsList)) {
        list.push([id, cmd, true]);
    }
    const commandsBody = createBody("Palette commands", sort(list));
    table.append(commandsBody);

    for (const [focus, listeners] of Object.entries(listenerHandlers)) {
        if (focus === "*") continue;
        const list = [];
        for (const [key, handlers] of Object.entries(listeners)) {
            if (key === "*") continue;
            if (handlers.string) {
                list.push([handlers.id, { string: handlers.string, shortcut: key }, false]);
            }
        }

        if (list.length) {
            const focusBody = createBody(focus, sort(list));
            table.append(focusBody);
        }
    }
}
