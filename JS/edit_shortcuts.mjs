import {
    addCommand,
    cleanupCommand,
    COMMANDS_OVERRIDE_KEY,
    commandsList,
    getOverrides,
    registerCommandShortcut,
} from "./cmd_palette.mjs";
import { createDialog } from "./dialog.mjs";
import { h, state } from "./helpers.mjs";
import { addKeyListener, listenerHandlers } from "./keyboard.mjs";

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
    const originalText = el.textContent;
    el.textContent = "";
    input.value = originalText;

    const prevFocus = state.focus;
    state.focus = "shortcut-input";

    el.append(input);
    input.focus();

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
    });
}

function renderCommand(command) {
    const [id, cmd] = command;

    const string = h("td", { className: "command-string", textContent: cmd.string });
    string.addEventListener("click", () => createInput(string));

    const shortcut = h("td", { className: "command-shortcut", textContent: cmd.shortcut });
    shortcut.addEventListener("click", () => createInput(shortcut));

    return h("tr", { className: "command", id }, string, shortcut);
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

    list.forEach((cmd) => body.append(renderCommand(cmd)));
    return body;
}

function addShortcutsDialog() {
    const { dialog, exitDialog } = createDialog();
    dialog.classList.add("zv-commands");
    const save = h("button", { className: "save-btn", textContent: "Save" });
    const close = h("button", { className: "close-btn", textContent: "✕", title: "Close" });

    save.addEventListener("click", () => {
        const dirtyCells = dialog.querySelectorAll(".zv-dirty");
        if (!dirtyCells) return;
        const overrides = getOverrides();
        for (const dirtyCell of dirtyCells) {
            const id = dirtyCell.closest(".command").id;
            overrides[id] = overrides[id] ?? {};
            const newValue = dirtyCell.textContent;
            if (dirtyCell.matches(".command-shortcut")) {
                Object.assign(overrides[id], { shortcut: newValue });
                Object.assign(commandsList[id], { shortcut: newValue });
                cleanupCommand(id);
                registerCommandShortcut(id, commandsList[id]);
            } else {
                Object.assign(overrides[id], { string: newValue });
                Object.assign(commandsList[id], { string: newValue });
            }
        }
        SessionStore.setCustomGlobalValue(COMMANDS_OVERRIDE_KEY, JSON.stringify(overrides));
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

    const commandsBody = createBody("Palette commands", sort(Object.entries(commandsList)));
    table.append(commandsBody);

    for (const [focus, listeners] of Object.entries(listenerHandlers)) {
        if (focus === "*") continue;
        const commands = [];
        for (const [key, handlers] of Object.entries(listeners)) {
            if (key === "*") continue;
            for (const { string } of handlers) {
                if (string) commands.push({ string, shortcut: key });
            }
        }

        if (commands.length) {
            // const focusBody = createBody(focus, sort(commands));
            // table.append(focusBody);
        }
    }
}
