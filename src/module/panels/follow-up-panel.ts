import {FollowUpActionData} from "../combat/follow-up-actions.js";
import {PersonaCombat, PersonaCombatant} from "../combat/persona-combat.js";
import {lockObject} from "../utility/anti-loop.js";
import {sleep} from "../utility/async-wait.js";
import {PersonaPanel} from "./sub-panel.js";


export class FollowUpPanel extends PersonaPanel {

  followUps: FollowUpActionData[] = [];
  activationRoll: number = -1;
  allowActAgain :boolean = true;
  _combatant: PersonaCombatant;

  constructor() {
    super ("follow-up-panel");
  }

  protected override buttonConfig() {
    const noActionLabel = this.allowActAgain ? "Act Again" : "No Follow-Up";
    return [
      {
        label: noActionLabel,
        onPress: () => this._noFollowUp(),
      }, {
        label: "End Turn",
        onPress: () => this._endTurn(),
      }
    ];
  }

  async _noFollowUp() {
    this.followUps = [];
    await this.pop();
  }

  async _endTurn() {
    if (this._combatant != PersonaCombat.combat?.combatant) {return;}
    await lockObject(this, async () => {
      await this.pop();
      await PersonaCombat.combat?.nextTurn();
      await sleep (3000);
    }, {"timeoutMs": 3000});
  }

  async setFollowUps(combatant: PersonaCombatant, data: FollowUpActionData[], activationRoll: number, allowActAgain : boolean) {
    this._combatant = combatant;
    this.followUps = data;
    if (data.length > 0) {
      await this.updatePanel();
    }
    this.activationRoll = activationRoll;
    this.allowActAgain = allowActAgain;
  }

  override activateListeners(html: JQuery) {
    super.activateListeners(html);
    PersonaCombat.combat?.followUp.activateListeners(html);
  }

  override get templatePath(): string {
    return "systems/persona/parts/combat-panel-follow-up-list.hbs";
  }

  override async getData() {
    const data = await super.getData();
    return {
      ...data,
      followUps: this.followUps,
      roll: this.activationRoll,
    };
  }

}

