import { addCommand, commandsList } from "./cmd_palette.mjs";
import { createDialog } from "./dialog.mjs";

export function setupSettings() {
    addCommand("zv-shortcuts", {
        string: "Zen-Vim shortcuts: edit",
        fn: addShortcutsDialog,
    });
    return true;
}

function renderCommand(command) {
    const row = document.createElement("tr");
    row.className = "command";
    const string = document.createElement("td");
    string.className = "command-string";
    string.textContent = command.string;
    row.append(string);
    const shortcut = document.createElement("td");
    shortcut.className = "command-shortcut";
    shortcut.textContent = command.shortcut;
    row.append(shortcut);
    return row;
}

function addShortcutsDialog() {
    const dialog = createDialog();
    dialog.className = "zv-commands";
    const table = document.createElement("table");
    table.className = "content";
    const head = document.createElement("thead");
    const body = document.createElement("tbody");
    table.append(head);
    table.append(body);
    const row = document.createElement("tr");
    const commandString = document.createElement("th");
    commandString.textContent = "Command";
    const commandShortcut = document.createElement("th");
    commandShortcut.textContent = "Shortcut";
    row.append(commandString);
    row.append(commandShortcut);
    head.append(row);
    const commands = Object.values(commandsList);
    commands.sort((a, b) => a.string > b.string);
    commands.forEach((cmd) => body.append(renderCommand(cmd)));
    dialog.append(table);
}
