import {FollowUpActionData} from "../combat/follow-up-actions.js";
import {PersonaCombat} from "../combat/persona-combat.js";
import {PersonaPanel} from "./sub-panel.js";


export class FollowUpPanel extends PersonaPanel {

  followUps: FollowUpActionData[] = [];
  activationRoll: number = -1;
  allowActAgain :boolean = true;

  constructor() {
    super ("follow-up-panel");
  }

  protected override buttonConfig() {
    const noActionLabel = this.allowActAgain ? "Act Again" : "No Follow-Up";
    return [
      {
        label: noActionLabel,
        onPress: () => this._noFollowUp(),
      }
    ];
  }

  async _noFollowUp() {
    this.followUps = [];
    await this.pop();
  }

  async setFollowUps(data: FollowUpActionData[], activationRoll: number, allowActAgain : boolean) {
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

