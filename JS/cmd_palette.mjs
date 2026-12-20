import { createDialog } from "./dialog.mjs";
import { getTranslationActor, getUrl, state, doAction } from "./helpers.mjs";
import { addKeyListener, removeKeyListener, replaceKeyListener } from "./keyboard.mjs";

let palette, input, commandsBlock, selectedIdx, activeCommand, exitDialog;

const inputPlaceholder = "Execute a command";

function createCmdPalette() {
    ({ dialog: palette, exitDialog } = createDialog("cmd_palette"));
    palette.id = "zv-command-palette";
    activeCommand = document.createElement("p");
    activeCommand.classList.add("selected-command", "d-none");
    palette.append(activeCommand);
    input = document.createElement("input");
    input.placeholder = inputPlaceholder;
    input.addEventListener("input", onCmdInput);
    palette.append(input);
    commandsBlock = document.createElement("div");
    commandsBlock.className = "commands";
    palette.append(commandsBlock);
    const noMatches = document.createElement("p");
    noMatches.classList.add("info", "d-none");
    noMatches.textContent = "No matches";
    palette.append(noMatches);
    return palette;
}

const COMMANDS_HISTORY_KEY = "zv-commands-history";

function getHistory() {
    const historyStr = SessionStore.getCustomGlobalValue(COMMANDS_HISTORY_KEY);
    if (!historyStr) return [];
    return historyStr.split("---").filter((id) => Object.hasOwn(commandsList, id));
}

function getSortedCommands() {
    const history = getHistory();
    const sortedCommands = history.reverse();
    const usedCommands = new Set(history);
    return [
        ...sortedCommands,
        ...Object.keys(commandsList).filter((cmd) => !usedCommands.has(cmd)),
    ];
}

function showCommandPalette() {
    if (document.querySelector("#zv-command-palette")) return;
    createCmdPalette();
    selectedIdx = 0;
    displayCommands(getSortedCommands());
    input.focus();
    state.focus = "cmd_palette";
}

function onCmdInput() {
    if (!activeCommand.classList.contains("d-none")) return;
    const command = input.value;
    const displayedCommands = [];
    const ids = getSortedCommands();
    for (const id of ids) {
        if (commandsList[id].string.toLowerCase().includes(command.toLowerCase())) {
            displayedCommands.push(id);
        }
    }
    displayCommands(displayedCommands);
}

export const COMMANDS_OVERRIDE_KEY = "COMMANDS_OVERRIDES";

export async function getCommandOverrides() {
    await SessionStore.promiseInitialized;
    return JSON.parse(SessionStore.getCustomGlobalValue(COMMANDS_OVERRIDE_KEY) || "{}");
}

async function setOverrides() {
    const overrides = await getCommandOverrides();
    Object.entries(overrides).forEach(([id, newArgs]) => overrideCommand(id, newArgs));
}

function overrideCommand(id, newArgs) {
    if (id in commandsList) {
        Object.assign(commandsList[id], newArgs);
    }
}

export async function setupCommandPalette() {
    addKeyListener(
        "tab",
        ["ctrl-shift-:", "ctrl-shift-p"],
        () => {
            showCommandPalette();
            return true;
        },
        "Show command palette",
    );

    const moveWithStep = (step) => {
        const length = commandsBlock.querySelectorAll(":scope > *").length;
        selectedIdx = (selectedIdx + step + length) % length;
        markFocusedCommand();
    };
    addKeyListener("cmd_palette", "arrowup", () => moveWithStep(-1));
    addKeyListener("cmd_palette", "ctrl-p", () => moveWithStep(-1));
    addKeyListener("cmd_palette", "arrowdown", () => moveWithStep(1));
    addKeyListener("cmd_palette", "ctrl-n", () => moveWithStep(1));

    addKeyListener("cmd_palette", "enter", () => {
        let cmdId = commandsBlock.querySelector(".selected").dataset.cmdId;
        if (!activeCommand.classList.contains("d-none")) {
            cmdId = activeCommand.textContent;
        }
        executeCommand(cmdId);
    });

    await setOverrides();
    for (const [id, cmd] of Object.entries(commandsList)) {
        registerCommandShortcut(id, cmd);
    }
}

function executeCommand(id) {
    let history = getHistory();
    history = history.filter((cmdId) => cmdId !== id);
    history.push(id);
    SessionStore.setCustomGlobalValue(COMMANDS_HISTORY_KEY, history.join("---"));
    const command = commandsList[id];
    if (!command.takesArgs) {
        command.fn();
        exitDialog();
        return;
    }
    if (!palette?.isConnected || activeCommand.classList.contains("d-none")) {
        showCommandPalette();
        input.focus();
        input.value = "";
        input.placeholder = "";
        commandsBlock.classList.add("d-none");
        activeCommand.classList.remove("d-none");
        activeCommand.textContent = id;
    } else {
        command.fn(input.value);
        exitDialog();
    }
}

function displayCommands(commandIds) {
    palette.querySelectorAll(".commands > *").forEach((el) => el.remove());
    palette.querySelector(".info").classList.toggle("d-none", !!commandIds.length);

    for (const id of commandIds) {
        const command = document.createElement("div");
        command.innerText = commandsList[id].string;
        command.dataset.cmdId = id;
        if (commandsList[id].shortcut) {
            const shortcut = document.createElement("span");
            shortcut.className = "shortcut";
            shortcut.textContent = commandsList[id].shortcut;
            command.append(shortcut);
        }
        command.addEventListener("click", () => executeCommand(id));
        commandsBlock.append(command);
    }
    markFocusedCommand();
}

function markFocusedCommand() {
    const commands = [...commandsBlock.querySelectorAll(":scope > *")];
    if (!commands.length) return;
    commandsBlock.querySelector(".selected")?.classList.remove("selected");
    selectedIdx = Math.max(0, Math.min(selectedIdx, commands.length - 1));
    const focusedCommand = commands[selectedIdx];
    focusedCommand.classList.add("selected");
    // if out of the viewport -> scroll
    const cmdRect = focusedCommand.getBoundingClientRect();
    const cmdBlockRect = commandsBlock.getBoundingClientRect();
    const bottomDiff = cmdRect.bottom - cmdBlockRect.bottom;
    const topDiff = cmdRect.top - cmdBlockRect.top;
    if (bottomDiff >= 0) {
        commandsBlock.scroll({
            top: commandsBlock.scrollTop + bottomDiff + 15,
        });
    } else if (topDiff <= 0) {
        commandsBlock.scroll({ top: commandsBlock.scrollTop + topDiff - 15 });
    }
}

async function split(query) {
    const url = getUrl(query);
    const tab = await gBrowser.addTrustedTab(url);
    gZenViewSplitter.splitTabs([gBrowser.selectedTab, tab], undefined, 1);
}

function openTab(url) {
    gBrowser.addTrustedTab(url, { inBackground: false });
}

function page(string, url) {
    return { string, fn: () => openTab(url) };
}

function toggleTheme() {
    const currentTheme = Services.prefs.getIntPref("zen.view.window.scheme"); // 0 or 1
    Services.prefs.setIntPref("zen.view.window.scheme", (currentTheme + 1) % 2);
}

function addToEssentials() {
    gZenPinnedTabManager.addToEssentials(window.gBrowser.selectedTab);
}

// TODO: right now claude says that the pasted query might be dangerous
// i'll find a way to bypass it later.
function openClaude(query) {
    const params = new URLSearchParams({ q: query });
    openTab(`https://claude.ai/new?${params}`);
}

async function togglePageTranslation() {
    const actor = getTranslationActor();
    const langState = actor.languageState;
    if (langState.requestedLanguagePair) {
        await actor.restorePage();
        gBrowser.selectedBrowser.focus();
        return;
    }
    const detectedLanguages = langState.detectedLanguages;
    if (!detectedLanguages) return;
    const { docLangTag, userLangTag, isDocLangTagSupported } = detectedLanguages;
    if (docLangTag && userLangTag && isDocLangTagSupported && docLangTag !== userLangTag) {
        actor.translate({ sourceLanguage: docLangTag, targetLanguage: userLangTag }, false);
        gBrowser.selectedBrowser.focus();
    }
}

async function takeScreenshot(region = "Visible") {
    const browser = gBrowser.selectedBrowser;
    const SSUtils = ScreenshotsUtils;
    await SSUtils.showPanelAndOverlay(browser, "ToolbarButton");
    try {
        await SSUtils.takeScreenshot(browser, region);
    } finally {
        await ScreenshotsUtils.closePanel(browser);
    }
    const blobURL = SSUtils.browserToScreenshotsState.get(browser)?.blobURL;
    if (blobURL) {
        await SSUtils.copyScreenshotFromBlobURL(blobURL, browser, "PreviewCopy");
    }
    SSUtils.exit(browser);
}

export const commandsList = {
    split: {
        string: "Split: open a new page in the split view",
        fn: split,
        shortcut: "ctrl-w v",
        takesArgs: true,
    },
    translate: {
        string: "Translate: toggle page translation",
        fn: togglePageTranslation,
        shortcut: "ctrl-w t",
    },
    theme: {
        string: "Theme: toggle mode",
        fn: toggleTheme,
    },
    screenshot_visible: {
        string: "Screenshot: save visible",
        fn: () => takeScreenshot("Visible"),
    },
    screenshot_page: {
        string: "Screenshot: save full page",
        fn: () => takeScreenshot("FullPage"),
    },
    screenshot_tool: {
        string: "Screenshot: open tool",
        fn: () => doAction("Browser:Screenshot"),
    },
    preferences: page("Preferences: open", "about:preferences"),
    preferences_search: page("Preferences: search engines", "about:preferences#search"),
    preferences_privacy: page("Preferences: privacy & security", "about:preferences#privacy"),
    preferences_sync: page("Preferences: sync", "about:preferences#sync"),
    translation: page("Translate: open tool", "about:translations#trg=en"),
    downloads: page("Downloads: open", "about:downloads"),
    pdf: page("PDF tool: open", "about:pdf"),
    task_manager: page("Task Manager: open", "about:processes"),
    unloads: page("Tabs: unload to free memory", "about:unloads"),
    addons: page("Add-ons: manage", "about:addons"),
    logins: page("Passwords: open", "about:logins"),
    config: page("Config: open", "about:config"),
    keyboard: page("Shortcuts: edit", "about:keyboard"),
    profiles: page("Profiles: manage", "about:profiles"),
    protections: page("Privacy: protections dashboard", "about:protections"),
    support: page("Troubleshooting: info", "about:support"),
    debugging: page("Debugging: extensions & workers", "about:debugging"),
    memory: page("Memory: report", "about:memory"),
    policies: page("Policies: view", "about:policies"),
    help: page("Help: check docs", "https://syozik.github.io/zen-vim/#modes"),
    compact_mode: {
        string: "Sidebar: toggle (show/hide)",
        fn: () => gZenCompactModeManager.toggle(),
        shortcut: "ctrl-w s",
    },
    add_to_essentials: {
        string: "Add current tab to essentials",
        fn: addToEssentials,
    },
    // new_window: {},
    claude: {
        string: "Claude: open a new claude chat with your question",
        fn: openClaude,
        takesArgs: true,
        shortcut: "ctrl-w a i",
    },
};

export function registerCommandShortcut(id, cmd) {
    if (!cmd.shortcut) return;
    addKeyListener("tab", cmd.shortcut, () => executeCommand(id));
    addKeyListener("cmd_palette", cmd.shortcut, () => executeCommand(id));
}

export const commandDefaults = Object.fromEntries(
    Object.entries(commandsList).map(([id, cmd]) => [id, { string: cmd.string, shortcut: cmd.shortcut }]),
);

export function addCommand(id, command) {
    commandsList[id] = command;
    commandDefaults[id] ??= { string: command.string, shortcut: command.shortcut };
    registerCommandShortcut(id, command);
}

export function modifyCommand(id, newCmd) {
    const oldCommand = commandsList[id];
    if (oldCommand.shortcut) {
        replaceKeyListener("tab", oldCommand.shortcut, { newKey: newCmd.shortcut });
        replaceKeyListener("cmd_palette", oldCommand.shortcut, { newKey: newCmd.shortcut });
    } else {
        registerCommandShortcut(id, newCmd);
    }
    Object.assign(commandsList[id], newCmd);
}

export function resetCommand(id) {
    const defaults = commandDefaults[id];
    if (!defaults) return;
    const current = commandsList[id];
    if (current?.shortcut) {
        removeKeyListener("tab", id);
        removeKeyListener("cmd_palette", id);
    }
    commandsList[id].string = defaults.string;
    commandsList[id].shortcut = defaults.shortcut;
    registerCommandShortcut(id, commandsList[id]);
}

export function resetAllCommands() {
    for (const id of Object.keys(commandsList)) {
        resetCommand(id);
    }
}
