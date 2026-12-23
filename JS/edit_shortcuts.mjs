import {
    addCommand,
    commandDefaults,
    COMMANDS_OVERRIDE_KEY,
    commandsList,
    getCommandOverrides,
    modifyCommand,
    resetAllCommands,
    resetCommand,
} from "./cmd_palette.mjs";
import { createDialog } from "./dialog.mjs";
import { h, state } from "./helpers.mjs";
import {
    addKeyListener,
    findListenerKey,
    getKeyOverrides,
    KEYS_OVERRIDE_KEY,
    listenerHandlers,
    replaceKeyListener,
    resetKeyListener,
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

function createResetBtn() {
    return h("button", { className: "reset-row-btn", textContent: "⟲", title: "Reset to default" });
}

function renderShortcut(entry) {
    const [id, cmd, isCommand] = entry;

    const string = h("td", { className: "string", textContent: cmd.string });
    string.addEventListener("click", () => createInput(string));

    const shortcut = h("td", { className: "shortcut", textContent: cmd.shortcut });
    shortcut.addEventListener("click", () => createInput(shortcut));

    const reset = createResetBtn();
    reset.dataset.isCommand = isCommand ? "true" : "";
    const resetCell = h("td", { className: "reset" }, reset);

    return h("tr", { className: `entry ${isCommand ? "command" : ""}`, id }, string, shortcut, resetCell);
}

function sort(list) {
    return list.sort((a, b) => a[1].string > b[1].string);
}

function createBody(title, list) {
    const body = document.createElement("tbody");

    const titleTr = document.createElement("tr");
    titleTr.className = "title-row";
    const titleTh = document.createElement("th");
    titleTh.setAttribute("colspan", 3);
    titleTh.setAttribute("scope", "colgroup");
    titleTh.textContent = title;
    titleTr.append(titleTh);
    body.append(titleTr);

    list.forEach((entry) => body.append(renderShortcut(entry)));
    return body;
}

function resetRow(row) {
    const id = row.id;
    const isCommand = row.classList.contains("command");
    const stringCell = row.querySelector(".string");
    const shortcutCell = row.querySelector(".shortcut");
    if (isCommand) {
        resetCommand(id);
        const defaults = commandDefaults[id] ?? {};
        stringCell.textContent = defaults.string ?? "";
        shortcutCell.textContent = defaults.shortcut ?? "";
    } else {
        const [focus, defaultKey] = id.split("::");
        const hasDefault = findListenerKey(focus, id) !== undefined;
        if (hasDefault) {
            resetKeyListener(focus, id);
            const currentKey = findListenerKey(focus, id);
            const handler = listenerHandlers[focus][currentKey] ?? {};
            stringCell.textContent = handler.string ?? "";
            shortcutCell.textContent = currentKey ?? "";
        } else {
            const originalKey = defaultKey ?? "";
            stringCell.textContent = "";
            shortcutCell.textContent = originalKey;
        }
    }
    stringCell.classList.remove("zv-dirty");
    shortcutCell.classList.remove("zv-dirty");
    row.querySelector(".reset-row-btn")?.classList.add("disabled");
}

function resetAllRows(dialog) {
    resetAllCommands();
    dialog.querySelectorAll(".entry").forEach(resetRow);
    SessionStore.setCustomGlobalValue(COMMANDS_OVERRIDE_KEY, "{}");
    SessionStore.setCustomGlobalValue(KEYS_OVERRIDE_KEY, "{}");
    dialog.querySelector(".save-btn")?.classList.add("disabled");
}

function updateResetButtons(dialog, commandOverrides, shortcutOverrides) {
    for (const row of dialog.querySelectorAll(".entry")) {
        const overrides = row.classList.contains("command") ? commandOverrides : shortcutOverrides;
        const btn = row.querySelector(".reset-row-btn");
        btn?.classList.toggle("disabled", !overrides[row.id]);
    }
    const hasOverrides = Object.keys(commandOverrides).length + Object.keys(shortcutOverrides).length > 0;
    dialog.querySelector(".reset-all-btn")?.classList.toggle("disabled", !hasOverrides);
}

async function addShortcutsDialog() {
    const { dialog, exitDialog } = createDialog();
    dialog.classList.add("zv-shortcuts");
    const save = h("button", { className: "save-btn disabled", textContent: "Save" });
    const resetAll = h("button", { className: "reset-all-btn", textContent: "Reset all" });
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
    dialog.append(h("div", { className: "header" }, title, save, resetAll, close));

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
    const resetTh = document.createElement("th");
    resetTh.textContent = "";
    row.append(commandString, commandShortcut, resetTh);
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

    const commandOverrides = await getCommandOverrides();
    const shortcutOverrides = await getKeyOverrides();
    updateResetButtons(dialog, commandOverrides, shortcutOverrides);

    table.addEventListener("click", (ev) => {
        const btn = ev.target.closest(".reset-row-btn");
        if (!btn || btn.classList.contains("disabled")) return;
        const entry = btn.closest(".entry");
        const isCommand = btn.dataset.isCommand === "true";
        const overrides = isCommand ? commandOverrides : shortcutOverrides;
        resetRow(entry);
        delete overrides[entry.id];
        SessionStore.setCustomGlobalValue(
            isCommand ? COMMANDS_OVERRIDE_KEY : KEYS_OVERRIDE_KEY,
            JSON.stringify(overrides),
        );
        updateResetButtons(dialog, commandOverrides, shortcutOverrides);
        if (!dialog.querySelector(".zv-dirty")) {
            save.classList.add("disabled");
        }
    });

    resetAll.addEventListener("click", () => {
        if (resetAll.classList.contains("disabled")) return;
        resetAllRows(dialog);
        for (const key of Object.keys(commandOverrides)) delete commandOverrides[key];
        for (const key of Object.keys(shortcutOverrides)) delete shortcutOverrides[key];
        updateResetButtons(dialog, commandOverrides, shortcutOverrides);
    });
}
