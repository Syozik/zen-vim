import { state } from "./helpers.mjs";
import { addKeyListener } from "./keyboard.mjs";

export function createDialog(focus = "dialog") {
    const dialog = document.createElement("div");
    dialog.className = "zv-dialog";
    document.body.append(dialog);
    state.focus = focus;

    const exitDialog = () => {
        document.querySelector(".zv-dialog")?.remove();
        if (state.focus === focus) {
            state.focus = "tab";
        }
    };
    addKeyListener(focus, "escape", exitDialog);
    document.addEventListener("click", (ev) => {
        if (state.focus === focus && !ev.target.closest(".zv-dialog")) {
            exitDialog();
        }
    });

    return { dialog, exitDialog };
}
