import {PersonaSettings} from "../../config/persona-settings.js";
import {PersonaActor} from "../actor/persona-actor.js";
import {PersonaActorSheetBase} from "../actor/sheets/actor-sheet-base.js";
import {PersonaAI} from "../combat/persona-ai.js";
import {PersonaCombat, PersonaCombatant, PToken} from "../combat/persona-combat.js";
import {Metaverse} from "../metaverse.js";
import {PersonaDB} from "../persona-db.js";
import {PersonaError} from "../persona-error.js";
import {lockObject} from "../utility/anti-loop.js";
import {sleep} from "../utility/async-wait.js";
import {HTMLTools} from "../utility/HTMLTools.js";
import {ItemUsePanel} from "./item-use-panel.js";
import {PersonaSwitchPanel} from "./persona-switch-panel.js";
import {PersonaPanel} from "./sub-panel.js";
import {UsableListPanel} from "./usable-list-panel.js";

export class CombatPanel extends PersonaPanel {
  private _target: U<PToken>;
  private static _instance: U<CombatPanel>;
  mode: "main" | "tactical" | "overview";
  tacticalTarget: U<PToken>;
  deferUpdate = false;
  static DEFER_SLEEP_TIME = 300 as const;
  _selectedPower: N<Power>;

  constructor() {
    super ("combat-panel");
    this.mode = "main";
  }

  override get autoActivateOnUpdate(): boolean {
    return true;
  }

  override buttonConfig() : SidePanel.ButtonConfig[] {
    const validState = this.combat != undefined && this._target != undefined;
    const turnCheck = !this._target || !this.combat
      ? false
      : this.combat.turnCheck(this._target);
    return [
      {
        label: "Persona",
        cssClasses : ["tall-button"],
        onPress: () => this._onPersonaModeSwitchButton(),
        enabled: () => this._target ? this._target.actor.personas.canSwitchPersonas && this._target.isOwner && turnCheck : false,
        visible: () => this._target ? this._target.isOwner && this._target.actor.personas.hasMultiplePersonas: false,
      }, {
        label: "Item",
        cssClasses : ["tall-button"],
        onPress: () => this._onInventoryButton(),
        visible: () => this._target != undefined
        && this._target?.actor.isPCLike() && this._target.isOwner,
        enabled: () => validState
        && this._target!.actor.canUseConsumables
        && turnCheck
      }, {
        label: "End Turn",
        onPress: () => this._onSelectEndTurn(),
        cssClasses : ["tall-button"],
        visible: () => this._target != undefined
        && this._target?.isOwner
        && PersonaCombat.combat != undefined
        && turnCheck,
        enabled: () =>
        this._target != undefined
        && PersonaCombat.combat?.combatant?.token == this._target
        && validState
        && turnCheck
        && (PersonaSettings.debugMode() || this.combat.outOfActions(this._target)),
      }, {
        label: "Take Action",
        onPress: () => this._jumpToControlledToken(),
        cssClasses : ["tall-button"],
        visible: () => this.mode != "main"
        && this.combat?.combatant?.isOwner == true
      }, {
        label: "Tactical",
        cssClasses : ["tall-button"],
        onPress: () => this._onTacticalMode(),
        visible: () => this.mode != "tactical",
      }, {
        label: "Overview",
        cssClasses : ["tall-button"],
        onPress: () => this.setMode("overview"),
        visible: () => this.mode != "overview"
      }, {
        label: "+1 action",
        onPress: () => this.target?.actor.refreshActions(1),
        visible: () => this.combat != undefined && this.mode == "main" && game.user.isGM && this.target != undefined,
      }, {
        label: "+1 opener",
        onPress: () =>{
          const comb = this.target ? this.combat?.getCombatantsByToken(this.target).at(0) : undefined;
          if (comb) {
            void this.combat?.openers.setOpenerUsed(comb, false);}
        },
        visible: () => this.combat != undefined && this.mode == "main" && game.user.isGM && this.target != undefined,

      } , {
        label: "Swap Ally (GM only)",
        onPress: async () => {
          if (await HTMLTools.cancelBox("Prompt PCs to choose new Ally?")) {return;}
          await Metaverse.chooseAlly();
        },
        visible: () => this.combat != undefined && this.mode == "overview" && game.user.isGM,



      }
    ];
  }

  get combat() : U<PersonaCombat> {
    const combat = PersonaCombat.combat;
    if (combat && !combat.isSocial) {return combat;}
    return undefined;
  }

  private async _jumpToControlledToken() {
    const combatant = PersonaCombat.combat?.combatant;
    if (!combatant  || !combatant.isOwner) {
      return;
    }
    await this.setMode("main", combatant.token);
  }

  get allowGMPCControl () {
    return game.users.filter(user => user.active && !user.isGM).length == 0;
  }

  get target() {
    if (this.mode == "tactical") {
      return this.tacticalTarget ?? this._target;
    }
    return this._target;
  }

  get actor() : U<ValidAttackers> {
    const actor = this.target?.actor;
    if (actor?.isValidCombatant()) {return actor;}
    return undefined;
  }

  override get templatePath(): string {
    const target = this.mode != "tactical" ? this.target?.actor : this.tacticalTarget?.actor ?? this.target?.actor;
    switch (this.mode) {
      case "tactical":
        return this._observerTemplate();
      case "overview":
        return this._combatOverview();
      case "main":
        break;
    }
    if (!target) {return "";}
    const comb = this.combat?.getCombatantsByActor(target).at(0);
    if (
      comb
      && PersonaCombat.isPersonaCombatant(comb)
      && PersonaCombat.getActiveController(comb) == game.user
    ) {
      return this._controlledTemplate();
    }
    return this._observerTemplate();
  }

  override activateListeners(html: JQuery) {
    super.activateListeners(html);
    html.find(".active-control-panel .main-power .pretty-power-name").on("click", ev => void this._onClickPower(ev));
    html.find(".active-control-panel button.basic-power").on("click", (ev) => void this._onClickPower(ev));
    html.find(".control-panel .token-name").on("click", ev => void this.openToken(ev));
    html.find(".control-panel button.return-button").on("click", (ev) => void this._onReturnToMainButton(ev));
    html.find(".active-control-panel .inventory-item:not(.faded)").on("click", (ev) => void this._onUseItem(ev));
    html.find(".control-panel .tacticalMode").on("click", (ev) => void this._onTacticalMode(ev));
    html.find(".control-panel button.persona-switch").on("click", (ev) => void this._onPersonaModeSwitchButton(ev));
    html.find(".control-panel button.persona-name-button").on("click", (ev) => void this._onPersonaSwitchButton(ev));
    html.find(".control-panel button.persona-name-button").on("click", (ev) => void this._onPersonaSwitchButton(ev));
    html.rightclick( (ev) => this._onReturnToMainButton(ev));
    html.find(".control-panel button.no-opener").on("click", (ev) => void this._onReturnToMainButton(ev));
    html.find(".control-panel .follow-ups .follow-up").on("click", (ev) => void this._onSelectFollowUp(ev));
    html.find(".follow-ups button.act-again").on("click", (ev) => void this._onReturnToMainButton(ev));
    html.find(".room-mods .mod").on("click", ev => this._openRoomMod(ev));
    html.find(".character-card").on("click", ev=> void this._onClickOverviewPortrait(ev));
    if (this.combat) {
      this.combat.followUp.activateListeners(html);
    }
    if ( this.target ) {
      this.target.actor.refreshTheurgyBarStyle();
    }
  }

  async selectCombatantIfNeeded(combatant: PersonaCombatant) : Promise<boolean> {
    if (!combatant.isOwner) {return false;}
    if (game.user.isGM && combatant.hasPlayerOwner && !this.allowGMPCControl) {return false;}
    await this.setMode("main", combatant.token);
    return true;
  }

  private async _setTacticalTarget(token: UN<PToken>) {
    if (!PersonaSettings.combatPanel()) {return;}
    if (token == undefined) {return;}
    if (this.tacticalTarget == token) {return;}
    if (!token.actor.isValidCombatant()) {return;}
    this.tacticalTarget = token;
    await this.updatePanelDeferred();
  }


  selectPower() : N<Power> {
    try {
      if (!this.target) {return null;}
      if (this.target.actor.isPCLike()) {return null;}
      return PersonaAI.selectPowerSimple(this.target.actor.persona());
    } catch (e) {
      PersonaError.softFail(e as Error);
      return null;
    }
  }

  private async _setTarget(token: UN<PToken>) {
    if (!PersonaSettings.combatPanel()) {return;}
    if (this._target == token) {return;}
    if (token == undefined || !token.actor) {
      this._target = undefined;
      return;
    }
    if (token.actor.isPC() && !token.actor.isRealPC()) {
      return;
    }
    if (!token.actor.isValidCombatant()) {return;}
    try {
      this._target = token;
      this._selectedPower = this.selectPower();
      await this.updatePanelDeferred();
    } catch (e) {
      if (e instanceof Error) {
        PersonaError.softFail(e.message, e);
        return;
      }
    }
  }

  async _refreshPanelState() {
    if (this.mode != "main") {return;}
    const token = this._target;
    if (!token) {
      PersonaError.softFail("Combat Panel: Main mode wtih no selected token");
      return;
    }
    const combat = PersonaCombat.combat;
    if (!combat) {return;}
    const combatant = combat.getCombatantsByToken(token).at(0);
    if (!combatant) {
      PersonaError.softFail(`Can't find combatant for token Id ${token.id} : ${token.name}`);
      return;
    }
    if (combat.combatant == combatant && !combat.openers.hasUsedOpener(combatant)) {
      await combat.openers.requestOpenerChoice(combatant as PersonaCombatant);
      return;
    }

  }

  private _controlledTemplate() : string {
    return "systems/persona/other-hbs/combat-panel-control.hbs";
  }

  private _observerTemplate(): string {
    return "systems/persona/other-hbs/combat-panel-obs.hbs";
  }

  private _combatOverview(): string {
    return "systems/persona/other-hbs/combat-panel-overview.hbs";
  }

  override async getData() {
    const data = await super.getData();
    const CONST = PersonaActorSheetBase.CONST();
    const actor = this.target?.actor;
    const combat = PersonaCombat.combat;
    const persona = actor?.persona();
    const token = this.target;
    if (!combat) {return {...data};}
    const roomModifiers = combat.getRoomEffects();
    const combatant = combat.getCombatantsByActor(actor as ValidAttackers).at(0);
    let engagedList : PersonaCombatant[] = [];
    if (combatant && PersonaCombat.isPersonaCombatant(combatant))  {
      engagedList = combat.getAllEngagedEnemies(combatant);
    }
    const turnOrder = this.turnOrderList();
    return {
      ...data,
      mode: this.mode,
      engagedList,
      selectedPower: this._selectedPower,
      CONST,
      target: this.target,
      combatant,
      persona,
      actor,
      token,
      roomModifiers,
      turnOrder,
    };
  }

  turnOrderList() : Combatant[] {
    const combat = PersonaCombat.combat;
    if (!combat) {return [];}
    const combatants = combat.turns.slice();
    const current = combat.combatant;
    if (!current) {return combatants;}
    let emergencyBreak = 0; 
    while (combatants[0] != current) {
      const c = combatants.shift()!;
      combatants.push(c);
      if (emergencyBreak++ > 1000) {
        PersonaError.softFail("Emergency Break on turnOrderList", combatants);
        return combatants;
      }
    }
    return combatants;
  }

  static get instance() : CombatPanel {
    if (!this._instance) {
      this._instance = new CombatPanel();
      this.initHooks();
    }
    return this._instance;
  }

  override prereqs() {
    return [
      ...super.prereqs(),
      () => PersonaDB.isLoaded
    ];
  }

  private async _onInventoryButton() {
    if (this._target && this._target.actor && this._target.actor.canUseConsumables) {
      if (this._target.actor.isPCLike()) {
        await this.push(new ItemUsePanel(this._target.actor, (x: Usable) => x.canBeUsedInCombat()));
      }
    }
  }

  override async updatePanel() {
    if (this.combat == undefined) {
      await this.deactivate();
      this.deferUpdate = false;
      return;
    }
    await this._refreshPanelState();
    await super.updatePanel();
    this.deferUpdate = false;
  }

  public async updatePanelImmediate() {
    await this.updatePanel();
  }

  public async updatePanelDeferred() {
    if (this.deferUpdate) {return;}
    this.deferUpdate = true;
    await sleep(CombatPanel.DEFER_SLEEP_TIME);
    if (!this.deferUpdate) {return;}
    await this.updatePanel();
    this.deferUpdate = false;
  }

  private async _onReturnToMainButton(ev: JQuery.ClickEvent) {
    ev.stopPropagation();
    if (this.mode == "main") {
      await this.setMode("overview");
      return;
    }
    const combatant = this.combat?.combatant;
    if (combatant && combatant.isOwner) {
      await this.setMode("main", combatant.token);
    } else {
      await this.setMode("overview");
    }
  }


  async setMode( mode: "main", target: PToken) : Promise<void>;
  async setMode( mode: "tactical", tacticalTarget: U<PToken>) :Promise<void>;
  async setMode( mode: "overview") :Promise<void>;
  async setMode( mode: CombatPanel["mode"], target ?: PToken): Promise<void>{
    await PersonaDB.waitUntilLoaded();
    this.mode = mode;
    if (target && this.combat?.getCombatantsByToken(target).length == 0) {
      //exits if the token selected isn't a combatant in the combat
      return;
    }
    switch (mode) {
      case "main":
        await this._setTarget(target);
        break;
      case "tactical":
        if (target && target.actor.isValidCombatant()) {
          await this._setTacticalTarget(target);
          break;
        }
        if (!target && this._target) {
          await this._setTacticalTarget(this._target);
          break;
        }
        break;
      case "overview": {
        this.tacticalTarget = undefined;
        break;
      }
      default:
        mode satisfies never;
    }
    await this.updatePanelDeferred();
  }

  private async _onSelectEndTurn( _ev ?: JQuery.ClickEvent) {
    if (this._target != this.combat?.combatant?.token) {return;}
    await lockObject(this, async () => {
      await this.combat?.nextTurn();
      await sleep (3000);
    }, {"timeoutMs": 3000});
  }

  private async _onSelectFollowUp(ev: JQuery.ClickEvent) {
    const combat = PersonaCombat.combat;
    if (!combat) {return;}
    const ret = await combat.followUp.chooseFollowUp(ev);
    if (ret) {
      if (combat.combatant?.token) {
        await this.setMode("main", combat.combatant?.token);
      }
    }
  }

  private async _onUseItem(ev: JQuery.ClickEvent) {
    ev.stopPropagation();
    if (!this.actor) {return;}
    const itemId = HTMLTools.getClosestData(ev, "itemId");
    const item = this.actor.items.find(item => item.id == itemId);
    if (!item) {
      throw new PersonaError(`Can't find Item Id:${itemId}`);
    }
    if (!item.isConsumable()) {
      throw new PersonaError(`Can't use this item`);
    }
    await UsableListPanel.useItemOrPower(this, this.actor, item);
  }

  private async _onClickPower(ev: JQuery.ClickEvent) {
    ev.stopPropagation();
    if (!this.actor) {return;}
    const powerId = HTMLTools.getClosestData(ev, "powerId");
    const power = this.actor.powers.find(power => power.id == powerId);
    if (!power) {
      throw new PersonaError(`Can't find Power Id:${powerId}`);
    }
    const ptype = power.system.type;
    if (ptype != "power" && ptype != "consumable")
    {throw new PersonaError(`powerId pointed to unsualbe power ${powerId}`);}
    await UsableListPanel.useItemOrPower(this, this.actor, power);
  }

  private async _onTacticalMode(ev?: JQuery.ClickEvent) {
    if (ev) { ev.stopPropagation();}
    await this.setMode("tactical", this._target);
  }

  private async _onPersonaModeSwitchButton(ev ?: JQuery.ClickEvent) {
    if (ev) {
      ev.stopPropagation();
    }
    if (!this.target) {return;}
    const actor = this.target.actor;
    const currentPersona = actor.persona();
    const filteredPList = actor.personaList
      .filter( p => !p.equals(currentPersona));
    if (filteredPList.length == 1) {
      if (!this.actor?.personas.canSwitchPersonas) {
        ui.notifications.notify("Can't swap right now.");
        return;
      }
      await actor.personas.switchPersona(filteredPList.at(0)!.source.id);
      await this.setMode("main", this.target);
      return;
    }

    await this.push(new PersonaSwitchPanel(this.target));
  }

  private async _onPersonaSwitchButton(event: JQuery.ClickEvent) {
    if (!this.isActiveControl()) {
      ui.notifications.warn("Can't switch personas right now");
      return;
    }
    const personaId = HTMLTools.getClosestData(event, "personaId");
    if (this.target) {
      await this.target.actor.personas.switchPersona(personaId as ValidAttackers["id"]);
    }
  }

  private _openRoomMod(ev: JQuery.ClickEvent) {
    const modId = HTMLTools.getClosestData<Item["id"]>(ev, "modId");
    const item = PersonaDB.getItemById(modId);
    if (item && item.isOwner) {item.sheet.render(true);}
  }

  async _onClickOverviewPortrait(ev: JQuery.ClickEvent) {
    const tokenId = HTMLTools.getClosestData<Actor["id"] | Foundry.Token["id"]>(ev, "targetId");
    if (!PersonaCombat.combat) {return;}
    const target = PersonaCombat.combat.combatants.find( c=> c.id == tokenId || c.token?.id == tokenId ||  c.actor?.id == tokenId);
    if (!target) {
      PersonaError.softFail(`Can't find target id: ${tokenId}`);
      return;
    }
    if (target.isOwner) {
      await this.setMode("main", target.token as PToken);
    } else {
      await this.setMode("tactical", target.token as PToken);
    }
    // await this.setTarget(target.token as PToken);
    return;
  }

  openToken(_ev: JQuery.ClickEvent) {
    this.actor?.sheet.render(true);
  }

  isActiveControl() : boolean {
    const combat = PersonaCombat.combat;
    if (!combat || combat.isSocial || combat.combatant?.token == undefined) {return false;}
    if (!this.target || !combat.turnCheck(this.target)) {return false;}
    return this.target?.actor?.isOwner ?? false;
    //TODO: may want to check that target is combatant in battle
  }

  static isActiveControl() : boolean {
    return this.instance.isActiveControl();
  }

  static init() {
    if (!this.instance) {
      //this getter initializes the hooks
      throw new Error("Can't initialize instance of Combat Panel");
    }
  }

  private static initHooks() {
    Hooks.on("controlToken", async (token : Foundry.Token<PersonaActor>, selected: boolean) => {
      if (Metaverse.getPhase() != "combat") {return;}
      const panel = this.instance;
      if (!selected) {
        if (panel.mode == "main") {
          await panel.setMode("overview");
        }
        return;
      }
      const actor = token?.document?.actor;
      const combat = game.combat as U<PersonaCombat>;
      if (!combat || combat.isSocial) {return;}
      if (!actor) {return;}
      if (actor.isValidCombatant() && actor.isOwner) {
        await panel.setMode("main", token.document as PToken);
        return;
      }
      return;
      // PersonaError.softFail("Selected non-owned token??!");
    });

    Hooks.on("deleteCombat", (_combat) => {
      void this.instance.deactivate();
    });

    Hooks.on("canvasInit", () => {
      void this.instance.setMode("overview");
    });

    Hooks.on("updateActor", (actor) => {
      if (this.instance.target?.actor == actor) {
        void this.instance.updatePanelDeferred();
      }
    });

    Hooks.on("refreshToken", (token) => {
      if (this.instance.target == token.document) {
        void this.instance.updatePanelDeferred();
      }
    });

    Hooks.on("updateToken", (token) => {
      if (this.instance.target == token) {
        void this.instance.updatePanelDeferred();
      }
    });

    Hooks.on("updateCombat", () => {
      void this.instance.updatePanelDeferred();
    });

    Hooks.on("updateCombatant", (comb) => {
      if (this.instance.mode == "overview") {
        void this.instance.updatePanelDeferred();
        return;
      }
      if (this.instance.target == comb.token || this.instance.tacticalTarget == comb.token) {
        void this.instance.updatePanelDeferred();
        return;
      }
    });

    Hooks.on("hoverToken", (token, isSelecting) => {
      if (this.instance.mode != "tactical") {return;}
      const panel = this.instance;
      if (isSelecting) {
        void panel.setMode("tactical", token.document as PToken);
        // void panel.setTacticalTarget(token.document as PToken);
      }
    });

    Hooks.on("DBLoaded", async () => {
      if (Metaverse.getPhase() == "combat") {
        await this.instance.activate();
      }
    });

    Hooks.on("usedPower", () => {
      if (Metaverse.getPhase() == "combat") {
        void this.instance.activate();
      }
    });

    Hooks.on('newActiveCombatant', (comb) => {
      const panel = this.instance;
      if (PersonaCombat.getActiveController(comb) == game.user) {
        void panel.setMode("main", comb.token);
      } else {
        void panel.setMode("overview");
      }
    });
  }

}

