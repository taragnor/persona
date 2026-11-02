import {PersonaSettings} from "../../config/persona-settings.js";
import {OpenerPanel} from "../panels/openers-panel.js";
import {UsableListPanel} from "../panels/usable-list-panel.js";
import {PersonaError} from "../persona-error.js";
import {PersonaRoller} from "../persona-roll.js";
import {PersonaSockets} from "../persona.js";
import {SidePanelManager} from "../side-panel/side-panel-manager.js";
import {lockObject} from "../utility/anti-loop.js";
import {randomSelect} from "../utility/array-tools.js";
import {HTMLTools} from "../utility/HTMLTools.js";
import {EngagementChecker} from "./engageChecker.js";
import {OpenerSaves} from "./opener-saves.js";
import {PersonaCombat, PersonaCombatant, PToken} from "./persona-combat.js";
import {PersonaTargetting} from "./persona-targetting.js";

export class OpenerManager {
  combat: PersonaCombat;
  openerSaves: OpenerSaves;
  static panel = new OpenerPanel();
  static OPENER_MSG_ID_FLAG = "openerMsgId" as const;

  // static OPENING_ACTION_COMBATANT_ID_FLAG = "openerCombatantId" as const;

  static OPENING_ACTION_FLAG_NAME = "openingActionData" as const;
  static OPENING_CHAT_NAME = "openerChatMsgId" as const;

  constructor(combat: PersonaCombat) {
    this.combat = combat;
    this.openerSaves = new OpenerSaves(combat);
  }

  get panel() : OpenerPanel {
    return OpenerManager.panel;
  }

  private async getOpenerMsg(combatant: PersonaCombatant, data: OpenerOptionsGroups[], rollTotal: number): Promise<string> {
    try {
      const openerMsg = await foundry.applications.handlebars.renderTemplate('systems/persona/parts/openers-list.hbs', {roll: rollTotal, openers: data, combatant});
      return openerMsg;
    } catch (e) {
      PersonaError.softFail("Problem with rendering Opener", e);
      return"ERROR";
    }
  }

  async storeOpenerChatMsg(msgId: U<ChatMessage["id"]>, combatant: Combatant) {
    //TODO: change this to store on combatant, mgiht be cause of odd turn rebound
    if (!msgId) {
      await combatant.unsetFlag("persona", OpenerManager.OPENING_CHAT_NAME);
      return;
    }
    await combatant.setFlag("persona", OpenerManager.OPENING_CHAT_NAME, msgId);
  }

  get chatMessage() : U<ChatMessage> {
    const combatant = this.combat.combatant;
    const msgId = combatant?.getFlag<ChatMessage["id"]>("persona", OpenerManager.OPENING_CHAT_NAME);
    if (!msgId) {return undefined;}
    return game.messages.get(msgId);
  }

  async onEndCombat() {
    // await PersonaError.asyncErrorWrapper(
    //   async () => await this.clearOpenerChoices(null)
    // );
  }

  async onEndTurn(comb: PersonaCombatant) {
    //should be revamped as GM only
    //this may be run by PCs so can't do any GM functions
    if (!game.user.isGM) {
      PersonaError.softFail("Player runing endTurn Fucntion in openers");
    }
    try {
      await this.clearOpenerChoices(comb);
      void this.panel.pop();
      // if (game.user.isGM && this.combat.combatant == comb) {
      await this.clearOpenerChoices(comb);
      // }
    } catch (e) {
      PersonaError.softFail(e as Error);
    }
  }

  private async storeOpenerChoices (combatant: PersonaCombatant,  openingReturn: OpenerOptionsGroups[]) : Promise<void> {
    if (!game.user.isGM) {
      PersonaError.softFail("Non GM attempting to store opener choices");
      return;
    }
    await combatant.setFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME, openingReturn);
    // await this.combat.setFlag("persona", OpenerManager.OPENING_ACTION_COMBATANT_ID_FLAG, combatant.id);
    // await this.combat.setFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME, openingReturn);
  }

  private async clearOpenerChoices(combatant: N<PersonaCombatant>)  {
    if (!game.user.isGM) {
      PersonaError.softFail(`${game.user.name} trying to clear Opener Choices, this requires GM permissions`);
      return;
    }
    if (combatant == null) {
      PersonaError.softFail("Null combatant for clearOpenerChoices");
      return;
    }
    // const lastCombatant = this.combat.getFlag("persona", OpenerManager.OPENING_ACTION_COMBATANT_ID_FLAG) as Combatant["id"];
    // if (combatant != null
    //   && (!lastCombatant || lastCombatant != combatant.id)
    // ) {
    //   return;
    // }
    await combatant.unsetFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME);
    // await this.combat.unsetFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME);
    await this.storeOpenerChatMsg(undefined, combatant);
  }

  getOpenerChoices()  : readonly OpenerOptionsGroups[] {
    const comb = this.combat.combatant;
    if (!comb) {
      PersonaError.softFail("No combatant for get OpenerChoices");
      return [];
    }
    const choices = (comb.getFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME) as OpenerOptionsGroups[]);
    // const choices = (this.combat.getFlag("persona", OpenerManager.OPENING_ACTION_FLAG_NAME) as OpenerOptionsGroups[]);
    if (typeof choices != "object" || !Array.isArray(choices))  {
      Debug (choices);
      return [];
    }
    return choices;
  }

  public async makeOpeningRoll() : Promise<Roll> {
    const openingRoll = await PersonaRoller.hiddenRoll();
    return openingRoll;
  }

  public async onOpeningRoll(rollTotal: number, combatant : U<PersonaCombatant> = PersonaCombat?.combat?.combatant ) : Promise< U<string>> {
    if (!combatant) {
      PersonaError.softFail("No combatnt to make opening roll wtih");
      return "ERROR";
    }
    await this.setOpenerUsed(combatant, false);
    const openingData = this._execOpeningRoll(combatant, rollTotal);
    if (!openingData) {return undefined;}
    await this.storeOpenerChoices(combatant, openingData);
    return await this.getOpenerMsg(combatant, openingData, rollTotal);
  }

  generateSituation(combatant: PersonaCombatant, rollValue: number) : N<SituationComponent.Roll> {
    const actor = combatant.actor;
    if (!actor) {return null;}
    return {
      rollType: "opener",
      user: actor.accessor,
      naturalRoll: rollValue,
      rollTags: ['opening'],
      rollTotal: rollValue,
      addedTags: [],
      DC: undefined,
      result: rollValue >= 11 ? "hit" : "miss",
    } satisfies SituationComponent.Roll;
  }

  private _execOpeningRoll( combatant: PersonaCombatant, rollValue: number) : N<OpenerOptionsGroups[]> {
    const returns :OpenerOptionsGroups[]= [];
    if (this.combat.isSocial) {return null;}
    const situation = this.generateSituation(combatant, rollValue);
    if (situation == null) {return null;}
    returns.push(
      ...this.openerSaves.openerSaves(combatant, situation ),
      this.mandatoryOtherOpeners(combatant, situation),
      this.otherOpeners(combatant, situation),
    );
    const mandatory = returns.find(r => r.options.some( o=> o.mandatory));
    if (mandatory) {
      return  [{
        msg: mandatory.msg,
        options: [mandatory.options.find(x=> x.mandatory)!],
      }];
    };
    const data = returns.filter(x=> x.msg.length > 0);
    return data;
  }

  private mandatoryOtherOpeners( combatant: PersonaCombatant, situation: SituationComponent.Roll): OpenerOptionsGroups {
    let options : OpenerOptionsGroups['options'] = [];
    const msg : string[] = [];
    if (!combatant.actor) {return { msg, options};}
    const mandatoryActions = combatant.actor.openerActions.filter( x=> x.hasTag('mandatory', combatant.actor));
    const usableActions = mandatoryActions
      .filter( action => {
        const useSituation = {
          rollTags: situation.rollTags,
          naturalRoll: situation.naturalRoll,
          rollTotal: situation.rollTotal,
          result: situation.result,
          addedTags: situation.addedTags,
          user: situation.user,
          target: situation.user,
          usedPower: action.accessor,
        } satisfies Situation;
        return action.testOpenerPrereqs(useSituation, combatant.actor);
      });
    options = usableActions
      .flatMap( action =>  {
        const possibleTargets= this.combat.combatants.contents.filter (x=> PersonaCombat.isPersonaCombatant(x));
        const targets= PersonaTargetting.getValidTargetsFor(action, combatant, possibleTargets, situation);
        if (targets.length == 0) {return [];}
        return [{
          combatant: combatant.id,
          mandatory: action.hasTag('mandatory', combatant.actor),
          optionName: action.name,
          toolTip: action.system.description,
          optionEffects: []
        }] satisfies OpenerOption[];
      });
    if (options.length > 0) {
      msg.push('Special Actions');
    }
    return { msg, options};
  }

  private otherOpeners( combatant: PersonaCombatant, situation: SituationComponent.Roll): OpenerOptionsGroups {
    let options : OpenerOptionsGroups['options'] = [];
    const msg : string[] = [];
    const actor = combatant.actor;
    if (!actor) {return {  msg, options};}
    if (!actor.isCapableOfAction()) {
      return { msg, options};
    }
    const persona = actor.persona();
    const openerActions = actor.openerActions;
    const usableActions = openerActions
      .filter( action => {
        const useSituation = {
          rollTags: situation.rollTags,
          naturalRoll: situation.naturalRoll,
          rollTotal: situation.rollTotal,
          result: situation.result,
          addedTags: situation.addedTags,
          user: situation.user,
          target: situation.user,
          usedPower: action.accessor,
        } satisfies Situation;
        if (!persona.canPayActivationCost(action)) {return false;}
        if (!persona.canUsePower(action)) {return false;}
        return action.testOpenerPrereqs(useSituation, combatant.actor);
      });
    options = usableActions
      .flatMap<OpenerOption>( action =>  {
        const possibleTargets = this.combat.combatants.contents.filter (x=> PersonaCombat.isPersonaCombatant(x));
        const targets= PersonaTargetting.getValidTargetsFor(action, combatant, possibleTargets);
        if (targets.length == 0) {return [];}
        return [{
          mandatory: action.hasTag('mandatory', combatant.actor),
          combatant: combatant.id,
          optionName: action.name,
          toolTip: action.system.description,
          // optionTxt: printableName ?? "",
          optionEffects: [],
          power: {
            powerId: action.id,
            targets: action.requiresTargetSelection() ? targets.map( x=> x.id): undefined,
          }
        }] satisfies OpenerOption[];
      });
    if (options.length > 0) {
      msg.push('Other Available Options');
    }
    return { msg, options};
  }

  async _onOpenerSelect (ev: JQuery.ClickEvent) {
    ev.stopPropagation();
    await lockObject(this, async () => {
      const groupIndex = Number(HTMLTools.getClosestData(ev, "groupIndex"));
      const openerIndex = Number(HTMLTools.getClosestData(ev, "openerIndex"));
      const targetIndex = Number(HTMLTools.getClosestDataSafe(ev, "targetIndex", -1));
      if (Number.isNaN(targetIndex) || targetIndex == -1) {
        await PersonaCombat.combat?.openers.execOpeningOption(groupIndex,  openerIndex);
        return;
      }
      await PersonaCombat.combat?.openers.execOpeningOption( groupIndex, openerIndex, targetIndex);
    }, {
      "inUseMsg":"already doing another opener",
      "timeoutMs": UsableListPanel.USE_POWER_TIMEOUT
    } );

  }

  activateListeners(html: JQuery) {
    html.find(".opener-selector .option-target").on("click", (ev) => void this._onOpenerSelect(ev));
    html.find(".opener-selector button.auto-option").on("click", (ev) => void this._onOpenerSelect(ev));
  }

  async cleanUpAfterOpener(combatant: PersonaCombatant) {
    await this.setOpenerUsed(combatant, true);
    await this.clearOpenerChoices(combatant);
    await this.panel.pop();
  }

  async onNoOpenerUsed(combatant: PersonaCombatant) {
    await this.setOpenerUsed(combatant, true);
  }

  // async modifyOpenerMsg( opener: OpenerOption) {
  async modifyOpenerMsg( opener: Pick<OpenerOption, "optionName">) {
    try {
      const msg = this.chatMessage;
      if (!msg) {return;}
      if (!msg.testUserPermission(game.user, "OWNER")) {
        const gmId = game.users.find(x=> x.isGM && x.active)?.id;
        if (!gmId) {
          PersonaError.softFail("No active GM can't modify opener message");
          return;
        }
        await PersonaSockets.verifiedSend("OPENER_MSG_EDIT_REQUEST", opener, gmId);
        return;
      }
      const choice = $(
        `<div class='opener-choice'>
        <span>Chosen Opener:</span>
        <span>${opener.optionName}</span>
        </div>
        `);
      const targetToReplace = $(msg.content).find('.opener-choices');
      const replacedData = targetToReplace.empty();
      replacedData.append(choice);
      const newContent = replacedData
        .parents().last().html();
      if (newContent) {
        await msg.update( {'content': newContent});
      }
    } catch (e) {
      PersonaError.softFail(e as Error);
      return;
    }
  }

  async onUpdateCombat(diffObject: FlagChangeDiffObject) : Promise<boolean> {
    //Check for opening changes
    if (diffObject?.flags?.persona?.openingActionData) {
      await this.combat.openers.requestOpenerChoice();
      return true;
    }
    return false;
  }

  static getMandatory(data: readonly OpenerOptionsGroups[]) : N<{group: OpenerOptionsGroups, option: OpenerOption}> { const group = data
    .find(r => r.options
      .some( o=> o.mandatory)
    );
    if (!group) {return null;}
    const option = group.options
    .find(o => o.mandatory)!;
    return {group, option};
  }

  async requestOpenerChoice(comb = this.combat.combatant) {
    if (!comb) { return; }
    if (comb != this.combat.combatant) {
      PersonaError.softFail("Combatnat isn't the active one");
      return;
    }
    if (!comb.actor.isOwner) { return; }
    if (game.user.isGM && comb.actor.hasActivePlayerOwner) { return; }
    const choices = this.getOpenerChoices();
    const panel = this.combat.panel;
    if (choices.every( x=> x.options.length == 0)) {
      await this.setOpenerUsed(comb, true);
      await panel.setMode("main", comb.token);
      await panel.activate();
      // await this.activatePanel(comb, []);
      return;
    }
    await panel.setMode("main", comb.token);
    await panel.activate();
    const mandatory = OpenerManager.getMandatory(choices);
    if (mandatory) {
      await this._execOpener(mandatory.option);
      return;
    }
    await this.activatePanel(comb, choices);
  }

  private async activatePanel(comb : PersonaCombatant, choices : readonly OpenerOptionGroup[] ) {
    this.panel.setOpenerList(comb, choices);
    await SidePanelManager.push(this.panel);
  }

  async execOpeningOption( groupIndex: number, openerIndex: number, targetIndex?: number) : Promise<void> {
    const choices = this.getOpenerChoices();
    const option = choices[groupIndex].options[openerIndex];
    if (!option) {
      PersonaError.softFail(`Can't find Opener option at group ${groupIndex}, option ${openerIndex}, `, choices);
      return;
    }
    await this._execOpener(option, targetIndex);
  }

  private validateCombatant(combatant: U<Combatant<ValidAttackers>>) : combatant is PersonaCombatant {
    if (!combatant || !PersonaCombat.isPersonaCombatant(combatant)) {
      PersonaError.softFail("Couldn't find Combatant to execute Opening Option");
      return false;
    }
    if (!combatant.isOwner) {
      PersonaError.userError("You don't own this combatant");
      return false;
    }
    if (!this.combat.turnCheck(combatant.actor)) {
      PersonaError.userError(`${combatant.name} is not currently able to take actions (Out of Turn Action?)`);
      return false;
    }
    return true;
  }

  private async _checkForIllegalOpener(combatant: PersonaCombatant) : Promise<boolean> {
    if (this.hasUsedOpener(combatant)) {
      if (!game.user.isGM) {
        PersonaError.userError(`${combatant.name} already used their opener`);
        return true;
      } else {
        if (await HTMLTools.cancelBox(`${combatant.name} already used their opener. Override?`)) {
          return true;
        }
      }
    }
    return false;
  }

  private async _execOpener(option: OpenerOption, targetIndex ?: number) {
    const combatant = this.combat.combatants.find(c=> c.id == option.combatant);
    if (!this.validateCombatant(combatant)) {
      return;
    }
    if (await this._checkForIllegalOpener(combatant)) {
      return;
    }
    await this.modifyOpenerMsg (option);
    if (option.power != undefined) {
      await this.execOpenerPower(combatant, option.power, targetIndex);
    } else {
      await this.simpleOpenerMsg(combatant, option);
    }
    await this.cleanUpAfterOpener(combatant);
    await this.processOptionEffects(combatant, option.optionEffects);

  }

  async execOpenerPower(combatant: PersonaCombatant, powerData: NonNullable<OpenerOption["power"]>, targetIndex ?: number) {
    const {powerId, targets} = powerData;
    const targetId =
      targetIndex != undefined
      && targetIndex >= 0
      && targets != undefined
      && targets.length > 0 ? targets[targetIndex]: undefined;
    const power = combatant.actor.openerActions
      .find( pwr=> pwr.id == powerId)
      ?? (combatant.actor.items.find( item=> item.id == powerId));
    if (!power || !power.isUsableType()) {
      PersonaError.softFail(`Couldn't find power id :${powerId} to execute opener`);
      return;
    }
    const resolvedTargets = targets != undefined
      ? this.combat.combatants
      .filter(comb => comb.id == targetId)
      .map(comb => comb?.token as PToken)
      : undefined;
    await this.combat.combatEngine.usePower(combatant.token, power, resolvedTargets, {isOpener: true});
  }

  async simpleOpenerMsg(combatant: PersonaCombatant, opener: OpenerOption ) {
    const content = `${combatant.name} takes opening action: ${opener.optionName ?? "Unnamed Choice"}`;
    const messageData: MessageData = {
      speaker: {
        token: combatant.token.id,
        actor: combatant.actor.id,
      },
      content: content,
      style: CONST.CHAT_MESSAGE_STYLES.OTHER,
    };
    await ChatMessage.create(messageData, {});
  }


  async processOptionEffects( combatant: PersonaCombatant, optionEffects: OptionEffect[]) {
    for (const effect of optionEffects) {
      switch (effect) {
        case "disengage":
          break;
        case "skipTurn":
          await this.advanceTurn(combatant);
          break;
        case "fightInSpirit":
          break;
        case "fade":
          await combatant.actor.increaseFadeState();
          break;
        case "revive":
          await combatant.actor.setHP(1);
          break;
        case "attackRandomEnemy": {
          const engaged = EngagementChecker.listOfCombatantsInMelee(combatant, this.combat)
          .filter( comb => comb.actor.getAllegiance() != combatant.actor.getAllegiance());
          const targets = engaged.length > 0 ? engaged.map( x=> x.token) : this.combat.getAllEnemiesOf(combatant.token).filter (x=> x.actor.isAlive());
          const choice = randomSelect(targets);
          await this.combat.combatEngine.usePower(combatant.token, combatant.actor.basicAttack, [choice], {isOpener: true});
          await this.advanceTurn(combatant);
          break;
        }
        case "attackAlly": {
          const engaged = EngagementChecker.listOfCombatantsInMelee(combatant, this.combat)
          .filter( comb => comb.actor.getAllegiance() == combatant.actor.getAllegiance());
          const targets = engaged.length > 0 ? engaged.map( x=> x.token) : PersonaCombat.getAllAlliesOf(combatant.token).filter (x=> x.actor.isAlive() && x != combatant.token);
          const choice = randomSelect(targets);
          await this.combat.combatEngine.usePower(combatant.token, combatant.actor.basicAttack, [choice], {isOpener:true});
          await this.advanceTurn(combatant);
          break;
        }
        case "throw-away-money": {
          if (!combatant.actor.isPC()) {break;}
          const thrownAmt = Math.round(combatant.actor.money * 0.10);
          await combatant.actor.spendMoney(thrownAmt);
          break;
        }
        default:
          effect satisfies never;
          break;
      }
    }
  }

  private async advanceTurn(combatant: PersonaCombatant) {
    if (combatant == PersonaCombat.combat?.combatant && combatant.actor.actionsRemaining <= 1) {
      await this.combat.nextTurn();
    }
  }

  hasUsedOpener(combatant: Combatant) : boolean {
    if (combatant != this.combat.combatant) {
      return true;
    }
    const used = combatant.getFlag("persona", "openerUsed") as boolean;
    return used ?? false;
  }

  async setOpenerUsed(combatant: Combatant, state : boolean, suppressOutOfTurnMsg = false) : Promise<void> {
    if (combatant != this.combat.combatant) {
      if (suppressOutOfTurnMsg || PersonaSettings.debugMode()) {return;}
      PersonaError.softFail(`trying to update opener Used for ${combatant.name} to ${state} when it is not its turn`);
      if (PersonaSettings.debugMode()) {
        debugger;
      }
      return;
    }
    await combatant.setFlag("persona", "openerUsed", state);
    // mostly for error purposes not going to set this
    // await this.clearOpenerChoices(combatant);
  }

}

export type OpenerOptionGroup = OpenerOptionsGroups;

export type OpenerOptionsGroups = {
  msg: string[],
  options: OpenerOption[]
}

export type OpenerOption = {
  mandatory: boolean,
  combatant: PersonaCombatant["id"],
  optionName: string,
  optionEffects: OptionEffect[],
  toolTip ?: string,
  power ?: {
    powerId: Power['id'],
    /** Only included if power has selectable targets, and lists a list of possible legal targets */
    targets: PersonaCombatant["id"][] | undefined,
  }
}

interface OptionEffects {
  'disengage': string;
  'skipTurn': string;
  'fightInSpirit': string;
  'revive': string;
  'attackRandomEnemy': string;
  'attackAlly': string;
  'throw-away-money': string;
  'fade': string;
}

type OptionEffect = keyof OptionEffects;


export type FlagChangeDiffObject = {
  flags ?: {
    persona?: CombatFlags
  }
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface CombatFlags extends Record<typeof OpenerManager["OPENING_ACTION_FLAG_NAME"], OpenerOption[]> {
  }
}

declare global {
  interface SocketMessage {
    "OPENER_MSG_EDIT_REQUEST": Pick<OpenerOption, "optionName">;
  }
}

Hooks.on("socketsReady", (s) => {
  s.setHandler("OPENER_MSG_EDIT_REQUEST", (data) => PersonaCombat.combat?.openers?.modifyOpenerMsg(data));
});


Hooks.on("renderChatMessageHTML", (_msg, content) => {
  const choices = $(content).find(".opener-choices").hide();
  $(content).find(".opener-block").on("click", (_ev) => {
    _ev.preventDefault();
    _ev.stopPropagation();
    choices.slideToggle(200);
  });
});
