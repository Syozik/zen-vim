const keys = ["A", "S", "D", "F", "G", "H", "J", "K", "L"];

/* Basically converting idx to the base of keys.length */
function getId(idx, l) {
    let id = [];
    while (idx > 0) {
        id.push(keys[idx % keys.length]);
        idx = parseInt(idx / keys.length);
    }
    while (id.length < l) {
        id.push("A");
    }
    return id.reverse().join("");
}

function isInViewport(el) {
    const window = this.contentWindow;
    const document = this.document;

    const { top, left, bottom, right, height, width } = el.getBoundingClientRect();
    return (
        height &&
        width &&
        top >= 0 &&
        left >= 0 &&
        bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
        right <= (window.innerWidth || document.documentElement.clientWidth)
    );
}

export class ZenVimHintsChild extends JSWindowActorChild {
    receiveMessage(msg) {
        if (msg.name === "getHintableElements") {
            let links = [...this.document.querySelectorAll("a[href]")];
            links = links.filter(isInViewport.bind(this));
            if (!links.length) return {};
            this.map = {};
            let l = 1;
            while (keys.length ** l < links.length) l++;
            let i = 0;
            for (const link of links) {
                const id = getId(i, l);
                this.map[id] = { url: link.href, rect: link.getBoundingClientRect() };
                i += 1;
            }
            this.document.addEventListener(
                "scroll",
                () => {
                    this.sendAsyncMessage("scroll");
                },
                { once: true },
            );
            return this.map;
        }
    }
}
