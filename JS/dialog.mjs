import { state } from "./helpers.mjs";
import { addKeyListener } from "./keyboard.mjs";

export function createDialog() {
    const dialog = document.createElement("div");
    dialog.id = "zv-dialog";
    document.body.append(dialog);
    addKeyListener("dialog", "escape", exitDialog);
    state.focus = "dialog";
    return dialog;
}

function exitDialog() {
    document.querySelector("#zv-dialog")?.remove();
    if (state.focus === "dialog") {
        state.focus = "tab";
    }
}

