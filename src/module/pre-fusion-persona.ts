import {FusionTable} from "../config/fusion-table.js";
import {LevelUpCalculator} from "../config/level-up-calculator.js";
import {PersonaActor} from "./actor/persona-actor.js";
import {PCSheet} from "./actor/sheets/pc-sheet.js";
import {FusionAnimation} from "./animation/persona-merge.js";
import {ActorConverters} from "./converters/actorConverters.js";
import {Persona} from "./persona-class.js";
import {PersonaCompendium} from "./persona-compendium.js";
import {PersonaDB} from "./persona-db.js";
import {PersonaError} from "./persona-error.js";
import {PersonaSockets} from "./persona.js";
import {removeDuplicates} from "./utility/array-tools.js";
import {HTMLTools} from "./utility/HTMLTools.js";

export class HypotheticalPersona extends Persona<PC> {

  declare source: Shadow;
  components: Shadow[];
  inherited: Power[] = [];

  MERGE_SFX_TIME = 6000 as const;

  constructor(result: Shadow, user :PC, components: Shadow[]) {
    super(result, user, result.startingPowers);
    this.components = components;
  }

  skillsToInherit(): number {
    return FusionTable.numOfInheritedSkills(this.components, this.source);
  }

  override get isHypothetical() : boolean {
    return true;
  }

  get canInitiateFusion() : boolean {
    if (this.components.some( shadow => shadow.isCompendiumEntry)) {return false;}
    if (!this.isHypothetical) { return false;}
    if (!this.user.isPC()) {return false;}
    return this.level <= this.user.level;
  }

  override get powerLearning() : never {
    throw new PersonaError("Hypothetical personas cannot learn powers");
  }

  async fusionProcess( sheetToUpdate: PCSheet) : Promise<U<Shadow>> {
    const maxSkillsToPick = this.skillsToInherit();
    while (this.inherited.length < maxSkillsToPick) {
      const skill = await this.selectSkillToInherit();
      if (skill) {
        this.inherited.push(skill);
      } else {
        if (this.inherited.length == 0) {
          ui.notifications.notify("Fusion Aborted");
          return undefined;
        }
        this.inherited.pop();
      }
      void sheetToUpdate.render(false);
    }
    if (await HTMLTools.cancelBox("Finalize Fusion", "Finalize this fusion? Are you sure you updated the compendium before doing this fusion?")) {
      this.inherited.pop();
      void sheetToUpdate.render(false);
      return await this.fusionProcess(sheetToUpdate);
    }
    // if (await HTMLTools.confirmBox("Finalize Fusion", "Finalize this fusion? Are you sure you updated the compendium before doing this fusion?")) {
    for (const component of this.components) {
      if (!component.compendiumEntry) {
        await component.copyToCompendium();
      }
      const compLvl = component.compendiumEntry?.level ?? 0;
      if (component.level > compLvl) {
        if (await HTMLTools.confirmBox(`Save ${component.name}`, `${component.name} to be fused is higher level than what's in the compendium, save to compendium?`)) {
          await component.copyToCompendium();
        }
      }
    }
    return await this.completeFusion();
  }

  override get mainPowers(): Power[] {
    const base= super.mainPowers;
    return base.concat(this.inherited);
  }

  get fusionXPBoost(): number {
    if (!this.tarot) {return 0;}
    if (!this.isHypothetical) {return 0;}
    const SL = this.user.getSocialSLWith(this.tarot);
    if (SL == 0) {return 0;}
    const situation : Situation = {
      user: this.user.accessor,
    };
    const XPBoost = this.user.getPersonalBonuses("fusion-xp-boost-sl-percent").total(situation, "standard");
    if (XPBoost <= 0) {return 0;}
    const levels = XPBoost * SL;
    const XPGain = LevelUpCalculator.XPToGainXLevels(this.totalXP, levels);
    return XPGain;
  }

  private async completeFusion() : Promise<Shadow> {
    const shadow = await this.createNewFusedPersona();
    void this.mergeSFX(shadow);
    await HypotheticalPersona.destroyComponents(this.user, this.components);
    await this.user.personas.addPersona(shadow);
    await this.fusionMsg(shadow);
    this.user.sheet.render(false);
    return shadow;
  }

  private async createNewFusedPersona() : Promise<Shadow>{
    const persona = await ActorConverters.toPersona(this.source, this.user);
    const basePowerSet = this.mainPowers.map( pwr => pwr.id);
    const bonusXP = this.fusionXPBoost;
    await persona.update( {"system.combat.powers": basePowerSet});
    await persona.basePersona.increaseXP(bonusXP);
    ui.notifications.notify( `created ${persona.name} as ${this.user.name}'s persona`);
    return persona;
  }

  private async mergeSFX(result: Shadow) {
    try {
      await FusionAnimation.fuse(this.components[0], this.components[1], result, this.MERGE_SFX_TIME);
    } catch (e) {
      PersonaError.softFail(e as Error);
    }
  }

  private static async sendDeleteRequest(user: ValidAttackers, components: Shadow[]) {
    const GMId = game.users.find(x => x.isGM && x.active)?.id;
    if (!GMId) {throw new PersonaError("No GM Detected");};
    return await PersonaSockets.verifiedSend("DELETE_PERSONA_COMPONENTS", {
      components: components.map (x=> x.id),
      user: user.id,
    }, GMId);
  }

  static async destroyComponents(user: ValidAttackers, components: Shadow[]) {
    if (!game.user.isGM) {
      await this.sendDeleteRequest(user, components);
      return;
    }
    const compList = components
      .filter( x=> x.isPersona() && !x.isCompendiumEntry); //want to prevent any chance of deleting a base shadow
    for (const personaShadow of compList) {
      try {
        if (!personaShadow.isPersona()
          || !personaShadow.isOwner
          || personaShadow.isCompendiumEntry
        ) {
          throw new PersonaError(`Invalid Shadow Type to delete for persona merge ${personaShadow.name} ${personaShadow.id}`);
        }
        await user.personas.deletePersona(personaShadow.id);
        await personaShadow.delete();
      } catch (e) {
        PersonaError.softFail(e as Error, `Error in deleting Persona ${personaShadow.name} ${personaShadow.id}`);
      }
    }
  }

  async fusionMsg(newPersona : Shadow) {
    const componentNames = this.components.map( x=> x.name).join(" ,");
    const content = `
    <h2> Fusion </h2>
    <div>Fused Personas: ${componentNames}</div>
    <div>Result: ${newPersona.name}</div>
    <div>Powers: ${newPersona.basePersona.mainPowers.map(x=> x.name).join (", ")} </div>`;
    // <div> NOTE: GM must manually delete component personas</div> `;
    const data : MessageData = {
      speaker: {
        scene: game.scenes.current.id,
        actor: this.user.id,
        token: undefined,
      },
      user: game.user,
      content,
      style: CONST.CHAT_MESSAGE_STYLES.OTHER,
    };
    await ChatMessage.create(data);
  }

  override canUsePower_getIneligibilityReason (_usable: UsableAndCard) : N<string> {
    return "Hypothetical Personas can't use powers";
  }

  private async selectSkillToInherit() : Promise<N<Power>> {
    const currentPowers= this.powers;
    const inheritableSkills = this.components
    .flatMap( shadow => shadow.mainPowers
      .filter( pwr => !pwr.hasTag("non-inheritable", null) && !pwr.hasTag("shadow-only", null))
      .filter( pwr => !currentPowers.includes(pwr))
    );
    const finalList :Record< Power["id"], Power["name"]>= Object.fromEntries(
      removeDuplicates(inheritableSkills)
      .map (pwr => [pwr.id, pwr.name])
    );
    const choice = await HTMLTools.singleChoiceBox(finalList);
    if (!choice) {return null;}
    const chosenPower = PersonaDB.getPower(choice as Power["id"]);
    return chosenPower ?? null;
  }

  override get theurgies() {
    //may nbeed to change this later for WC therugies
    return [];
  }

  override get bonusPowers() { return []; }
  override get navigatorSkills() { return []; }
  override get openers() { return []; }
  override get followUpMoves() { return []; }
}

Hooks.on("socketsReady", (manager) => {

  manager.setHandler("DELETE_PERSONA_COMPONENTS", async ({user, components}) => {
    const FUser = game.actors.get(user) as U<ValidAttackers>;
    const FComponents = components.map (c=> game.actors.get(c)) as U<PersonaActor>[];
    if (FUser && FUser.isValidCombatant() && FComponents.every (c => c != undefined && c.isShadow())) {
      await HypotheticalPersona.destroyComponents(FUser, FComponents);
    }
  });

});

declare global {
  interface SocketMessage {
    "DELETE_PERSONA_COMPONENTS": {
      user: ValidAttackers["id"],
      components: Shadow["id"][],
    }
  }

}
