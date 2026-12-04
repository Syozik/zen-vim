export class ZenVimHintsParent extends JSWindowActorParent {
    receiveMessage(msg) {
        if (msg.name === "scroll") {
            const win = this.browsingContext?.topChromeWindow;
            win?.document.dispatchEvent(new CustomEvent("child_scroll"));
        }
    }
}
