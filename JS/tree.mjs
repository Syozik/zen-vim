import { addCommand } from "./cmd_palette.mjs";
import { DEPTH_KEY, getDepth, getVisibleTabs, setDepth, state, toggleFold } from "./helpers.mjs";
import { addKeyListener, isHolding } from "./keyboard.mjs";

function isFoldable(tab) {
    return tab && tab.classList.contains("foldable");
}

function makeTabNotFoldable(tab) {
    if (!isFoldable(tab)) return;
    tab.classList.remove("foldable");
    tab.querySelector(".zen-vim-fold-btn")?.remove();
}

function promoteChildren(t) {
    const tab = t.closest("tab-group") ?? t;
    const depth = getDepth(tab);
    let nextTab = tab.nextElementSibling;
    while (nextTab && getDepth(nextTab) > depth) {
        setDepth(nextTab, getDepth(nextTab) - 1);
        nextTab = nextTab.nextElementSibling;
    }
    makeTabNotFoldable(tab);
}

function promoteTab(t, minDepth) {
    const tab = t.closest("tab-group") ?? t;
    const currentDepth = getDepth(tab);
    if (!currentDepth) return;
    let prevTab = tab.previousElementSibling;
    while (getDepth(prevTab) > minDepth) {
        prevTab = prevTab.previousElementSibling;
    }
    let idx = gBrowser.visibleTabs.indexOf(prevTab) + 1;
    setDepth(tab, minDepth);
    let nextTab = tab.nextElementSibling;
    gBrowser.moveTabTo(tab, { tabIndex: idx++ });
    while (nextTab && getDepth(nextTab) > currentDepth) {
        gBrowser.moveTabTo(nextTab, { tabIndex: idx++ });
        setDepth(nextTab, getDepth(nextTab) - currentDepth + minDepth);
        nextTab = nextTab.nextElementSibling;
    }
}

function oneLevelHigher(tab = gBrowser.selectedTab) {
    const currentDepth = getDepth(tab);
    promoteTab(tab, currentDepth - 1);
}

function updateTab(tab) {
    if (!tab) return;
    const nextTab = tab.nextElementSibling;
    if (nextTab && getDepth(nextTab) <= getDepth(tab)) {
        makeTabNotFoldable(tab);
    }
}

function getSubtree(tab) {
    const subtree = [tab];
    let nextTab = tab.nextElementSibling;
    while (nextTab && getDepth(nextTab) > getDepth(tab)) {
        subtree.push(nextTab);
        nextTab = nextTab.nextElementSibling;
    }
    return subtree;
}

function leaveChildren(tab) {
    unfold(tab);
    promoteChildren(tab);
}

function unfold(t) {
    const tab = t.closest("tab-group") ?? t;
    if (tab.classList.contains("folded")) toggleFold(tab);
}

// The middle half of a tab nests, the edges are left for reordering.
function getDropParent(e, draggedTab) {
    const target = e.target.closest?.(".tabbrowser-tab:not([pinned], [zen-glance-tab])");
    if (!target || target === draggedTab) return null;
    if (draggedTab.multiselected || draggedTab.closest("tab-group")) return null;
    const { top, height } = target.getBoundingClientRect();
    const position = (e.clientY - top) / height;
    return position > 0.25 && position < 0.75 ? target : null;
}

function waitForTabRemoval(tab, timeout = 2000) {
    return new Promise((resolve) => {
        if (!tab.isConnected) return resolve();

        const observer = new MutationObserver(() => {
            if (!tab.isConnected) done();
        });
        const timer = setTimeout(done, timeout);

        function done() {
            observer.disconnect();
            clearTimeout(timer);
            resolve();
        }

        observer.observe(gBrowser.tabContainer, {
            childList: true,
            subtree: true,
        });
    });
}

export function setupTree() {
    const TAB_ID_KEY = "zen-vim-tab-id";
    const PARENT_KEY = "zen-vim-parent-tab";

    function getTabId(tab) {
        let id = SessionStore.getCustomTabValue(tab, TAB_ID_KEY);
        if (!id) {
            id = crypto.randomUUID();
            SessionStore.setCustomTabValue(tab, TAB_ID_KEY, id);
        }
        return id;
    }

    function restoreDepth(t) {
        const tab = t.closest("tab-group") ?? t;
        const depth = parseInt(SessionStore.getCustomTabValue(t, DEPTH_KEY)) || 0;
        setDepth(tab, depth);
        const prevTab = tab.previousElementSibling;
        if (prevTab && getDepth(prevTab) < depth) makeTabFoldable(prevTab);
    }

    function makeTabFoldable(t) {
        const tab = t.closest("tab-group") ?? t;
        if (isFoldable(tab)) return;
        tab.classList.add("foldable");
        const btn = document.createElement("div");
        btn.className = "zen-vim-fold-btn";
        btn.addEventListener("mousedown", (e) => e.stopPropagation());
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleFold(tab);
        });
        tab.querySelector(".tab-content").prepend(btn);
    }

    function indentTab(withChildren) {
        if (state.currentTab.pinned) return;
        const tab = state.currentTab.closest("tab-group") ?? state.currentTab;
        const depth = getDepth(tab);
        let sibling = tab.previousElementSibling;
        while (sibling && getDepth(sibling) > depth) {
            sibling = sibling.previousElementSibling;
        }
        // Zen keeps an invisible empty tab and buttons next to the real tabs.
        if (!(sibling?.tabs?.[0] ?? sibling)?.visible || getDepth(sibling) < depth) return;
        if (!withChildren) leaveChildren(tab);
        getSubtree(tab).forEach((t) => setDepth(t, getDepth(t) + 1));
        makeTabFoldable(sibling);
        unfold(sibling);
    }

    function unindentTab(withChildren) {
        if (state.currentTab.pinned) return;
        const tab = state.currentTab.closest("tab-group") ?? state.currentTab;
        const depth = getDepth(tab);
        if (!depth) return;
        if (!withChildren) leaveChildren(tab);
        const subtree = getSubtree(tab);
        const prevTab = tab.previousElementSibling;
        // Siblings below would become children of the tab, so it moves past them.
        let lastSibling = subtree.at(-1);
        while (getDepth(lastSibling.nextElementSibling) >= depth) {
            lastSibling = lastSibling.nextElementSibling;
        }
        subtree.forEach((t) => setDepth(t, getDepth(t) - 1));
        if (lastSibling !== subtree.at(-1)) gBrowser.moveTabsAfter(subtree, lastSibling);
        updateTab(prevTab);
    }

    function nestUnder(newTab, parent) {
        const tabs = gBrowser.tabs.filter((t) => t !== newTab);
        let parentIdx = tabs.indexOf(parent);
        if (parent.closest("tab-group")) {
            const lastTab = parent.closest("tab-group").querySelector("tab:last-of-type");
            parentIdx = tabs.indexOf(lastTab);
        }
        gBrowser.moveTabTo(newTab, { tabIndex: parentIdx + 1 });
        const parentLevel = getDepth(parent);
        setDepth(newTab, parentLevel + 1);
        makeTabFoldable(parent);
    }

    function onNewTabOpen(e) {
        const newTab = e.target;
        newTab.addEventListener("dragstart", onDragStart);
        const parent = newTab.openerTab;
        if (!parent || parent.pinned) return;
        nestUnder(newTab, parent);
    }

    function onTabMove(e) {
        const currIndex = e.detail.currentTabState.tabIndex;
        const prevIndex = e.detail.previousTabState.tabIndex;
        let parentIndex;
        if (currIndex <= prevIndex) parentIndex = prevIndex;
        else parentIndex = prevIndex - 1;
        if (parentIndex < 0) return;

        const prevParent = gBrowser.tabs[parentIndex];
        if (prevParent && prevParent.classList.contains("foldable")) {
            const nextEl = prevParent.nextElementSibling;
            if (!nextEl || getDepth(prevParent) >= getDepth(nextEl)) {
                makeTabNotFoldable(prevParent);
            }
        }
    }

    function onTabRestored(e) {
        const tab = e.target;
        restoreDepth(tab);
        SessionStore.deleteCustomTabValue(tab, PARENT_KEY);
        const id = SessionStore.getCustomTabValue(tab, TAB_ID_KEY);
        if (!id) return;
        SessionStore.getClosedTabDataForWindow(window)
            .filter((t) => t.state.extData?.[PARENT_KEY] === id)
            .sort((a, b) => a.pos - b.pos)
            .forEach((t) => SessionStore.undoCloseById(t.closedId));
    }

    async function onTabClose(e) {
        const tab = e.target.closest("tab-group") ?? e.target;
        const depthLevel = getDepth(tab);

        const prevTab = tab.previousElementSibling;

        if (isHolding("shift")) {
            const descendants = [];
            let nextTab = tab.nextElementSibling;
            while (nextTab && getDepth(nextTab) > depthLevel) {
                descendants.push(nextTab);
                nextTab = nextTab.nextElementSibling;
            }
            if (descendants.length) {
                const id = getTabId(tab);
                for (const child of descendants.reverse()) {
                    gZenUIManager.shakeElement(child);
                    SessionStore.setCustomTabValue(child, PARENT_KEY, id);
                    gBrowser.removeTab(child, { animate: true });
                }
            }
        } else {
            promoteChildren(tab);
        }
        await waitForTabRemoval(tab);
        updateTab(prevTab);
    }

    function onDragStart(e) {
        const tab = e.currentTarget;
        const tabDepth = getDepth(tab);
        const prevTab = tab.previousElementSibling;
        const prevTabDepth = getDepth(prevTab);
        let nextTab = tab.nextElementSibling;
        if (prevTab && prevTabDepth < getDepth(tab)) {
            if (!nextTab || getDepth(nextTab) <= prevTabDepth) {
                tab.addEventListener("dragend", () => makeTabNotFoldable(prevTab), { once: true });
            }
        }

        let dropParent = null;
        const onDragOver = (ev) => {
            dropParent?.classList.remove("zen-vim-drop-parent");
            dropParent = getDropParent(ev, tab);
            dropParent?.classList.add("zen-vim-drop-parent");
        };
        window.addEventListener("dragover", onDragOver, true);

        const onDragEnd = (ev) => {
            window.removeEventListener("dragover", onDragOver, true);
            dropParent?.classList.remove("zen-vim-drop-parent");
            setDepth(tab, 0);
            makeTabNotFoldable(tab);
            while (nextTab && getDepth(nextTab) > tabDepth) {
                nextTab.classList.remove("folded-hidden");
                setDepth(nextTab, getDepth(nextTab) - 1);
                nextTab = nextTab.nextElementSibling;
            }
            const { dropEffect, mozUserCancelled } = ev.dataTransfer;
            const isMoved = dropEffect === "move" && !mozUserCancelled;
            // Holding the tab long enough makes Zen split the two tabs instead.
            const isSplit = tab.closest("tab-group");
            if (dropParent && isMoved && !isSplit) {
                nestUnder(tab, dropParent);
                unfold(dropParent);
            }
        };
        tab.addEventListener("dragend", onDragEnd, { once: true });
    }

    // Without the reset, the second ">" would also start the next ">>".
    const onShiftKey = (fn, withChildren) => () => {
        state.pressedHistory = [];
        fn(withChildren);
    };
    addKeyListener("sidebar", "shift-> shift->", onShiftKey(indentTab, false), "Indent tab");
    addKeyListener(
        "sidebar",
        "shift-> s",
        onShiftKey(indentTab, true),
        "Indent tab with its children",
    );
    // "<" needs no shift on some layouts.
    addKeyListener(
        "sidebar",
        ["shift-< shift-<", "< <"],
        onShiftKey(unindentTab, false),
        "Unindent tab",
    );
    addKeyListener(
        "sidebar",
        ["shift-< s", "< s"],
        onShiftKey(unindentTab, true),
        "Unindent tab with its children",
    );
    // Keeps the first key from reaching the page, Vimium uses << and >> too.
    addKeyListener("sidebar", ["shift->", "shift-<", "<"], () => {});

    addKeyListener(
        "sidebar",
        "p",
        () => oneLevelHigher(state.currentTab),
        "Promote current tab one level higher",
    );
    addKeyListener(
        "sidebar",
        "t",
        () => promoteTab(state.currentTab, 0),
        "Promote current tab to the top",
    );
    addKeyListener(
        "sidebar",
        "c",
        () => promoteChildren(state.currentTab),
        "Promote tab's children",
    );

    addCommand("promoteTab", {
        string: "Tree: promote tab one level higher",
        fn: oneLevelHigher,
    });
    addCommand("promoteTabToRoot", {
        string: "Tree: promote tab to the top",
        fn: () => promoteTab(gBrowser.selectedTab, 0),
    });
    addCommand("promoteTabChildren", {
        string: "Tree: promote tab's children",
        fn: () => promoteChildren(gBrowser.selectedTab),
    });

    // a little hack for now.
    setTimeout(() => {
        const tabs = getVisibleTabs();
        tabs.forEach(restoreDepth);
        for (const tab of tabs) {
            const nextTab = tab.nextElementSibling;
            if (nextTab && getDepth(tab) < getDepth(nextTab)) {
                makeTabFoldable(tab);
            }
            tab.addEventListener("dragstart", onDragStart);
        }
    }, 100);

    gBrowser.tabContainer.addEventListener("click", (ev) => {
        if (!ev.target.matches(".tab-close-button")) return;
        const tab = ev.target.closest("tab");
        gBrowser.removeTab(tab, { animate: true });
    });
    gBrowser.tabContainer.addEventListener("TabOpen", onNewTabOpen);
    gBrowser.tabContainer.addEventListener("TabMove", onTabMove);
    window.addEventListener("TabClose", onTabClose, true);
    gBrowser.tabContainer.addEventListener("SSTabRestoring", onTabRestored);

    // Split handlers
    const origSplitTabs = gZenViewSplitter.splitTabs;
    const origRemoveGroup = gZenViewSplitter.removeGroup;
    gZenViewSplitter.splitTabs = function (...args) {
        const depth = getDepth(gBrowser.selectedTab);
        const wasFoldable = isFoldable(gBrowser.selectedTab);
        const result = origSplitTabs.apply(this, args);
        for (const tab of result.tabs) {
            setDepth(tab, 0);
            makeTabNotFoldable(tab);
        }
        const group = document.getElementById(result.groupId);
        setDepth(group, depth);
        const nextTab = group.nextElementSibling;
        if (wasFoldable && nextTab && getDepth(nextTab) > depth) makeTabFoldable(group);
        // Since splitting moves tabs, the previous tab may lose the "foldable"
        // status because the group didn't have the depth set yet.
        const prevTab = group.previousElementSibling;
        if (prevTab && getDepth(prevTab) < depth) makeTabFoldable(prevTab);
        return result;
    };
    gZenViewSplitter.removeGroup = function (...args) {
        const group = this._data[args[0]];
        const groupDepth = getDepth(document.getElementById(group.groupId));
        for (const tab of group.tabs) {
            setDepth(tab, groupDepth);
            makeTabNotFoldable(tab);
        }
        return origRemoveGroup.apply(this, args);
    };
}
