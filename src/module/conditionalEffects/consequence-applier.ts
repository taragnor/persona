import {CancelTrigger, CheckParam} from "../../cancel-check-effect.js";
import {LocalEffect, OtherEffect, StatusEffect} from "../../config/consequence-types.js";
import {PersonaSettings} from "../../config/persona-settings.js";
import {StatusEffectId, statusMap} from "../../config/status-effects.js";
import {PersonaActor} from "../actor/persona-actor.js";
import {EvaluatedDamage} from "../combat/damage-calc.js";
import {FinalizedCombatResult, ResolvedActorChange} from "../combat/finalized-combat-result.js";
import {PersonaAnimation} from "../combat/persona-animations.js";
import {PersonaCombat, PToken} from "../combat/persona-combat.js";
import {PersonaSFX} from "../combat/persona-sfx.js";
import {ActorConverters} from "../converters/actorConverters.js";
import {TreasureSystem} from "../exploration/treasure-system.js";
import {PersonaItem} from "../item/persona-item.js";
import {Metaverse} from "../metaverse.js";
import {NavigatorVoiceLines} from "../navigator/nav-voice-lines.js";
import {StatusDuration} from "../persona-ae.js";
import {Persona} from "../persona-class.js";
import {PersonaDB} from "../persona-db.js";
import {PersonaError} from "../persona-error.js";
import {PersonaVariables} from "../persona-variables.js";
import {SocialActionExecutor} from "../social/exec-social-action.js";
import {TriggeredEffect} from "../triggered-effect.js";
import {randomSelect, weightedChoice} from "../utility/array-tools.js";
import {Logger} from "../utility/logger.js";

export class ConsequenceApplier {

  static INSTANT_STATUS_REMOVE_DELAY = 6000;

  public static async applyLocalEffect( effect: Sourced<LocalEffect>, actor : N<PersonaActor>) : Promise<void> {
    await PersonaError.asyncErrorWrapper(  () => this._applyLocalEffect(effect, actor));
  }

  private static async _applyLocalEffect( effect: Sourced<LocalEffect>, actor : N<PersonaActor>) : Promise<void> {
    switch (effect.type) {
      case "social-card-action":
        await SocialActionExecutor.execSocialCardAction(effect, actor);
        break;
      default:
        effect.type satisfies never;
        throw new PersonaError(`Unknown Type ${effect.type as string}`);
    }
  }

  static async applyActorChange (change: ResolvedActorChange<ValidAttackers>, power: U<UsableAndCard>, attacker ?: UniversalTokenAccessor<PToken>) : Promise<FinalizedCombatResult[]> {
    if (!game.user.isGM) {
      throw new PersonaError(`Non-GM ${game.user.name} trying to access the consequence applier`);
    }
    const chained : FinalizedCombatResult[] = [];
    const actor = PersonaDB.findActor(change.actor);
    const token  = change.actor.token ? PersonaDB.findToken(change.actor.token) as PToken: undefined;
    for (const status of change.addStatus) {
      try {
        chained.push(
          ...(await this._applyStatus(status, actor, power, attacker, token))
        );
      } catch (e) {
        PersonaError.softFail(`Error applying status: ${status.id}`, e);
      }
    }
    for (const dmg of change.damage)  {
      try {
        chained.push(...await this._applyDamage(actor, token, dmg, power, attacker));
      } catch (e) {
        PersonaError.softFail(`Error applying Damage to ${actor.name}`, e);
      }
    }
    for (const status of change.removeStatus) {
      chained.push(
        ...(await this._removeStatus(status.id, actor, power, attacker, token))
      );
    }
    const mpmult = 1;
    const mutableState =  {
      mpCost: 0,
      theurgy: 0,
    } satisfies MutableActorState;
    for (const otherEffect of change.otherEffects) {
      try {
        chained.push(
          ...(await this._applyOtherEffect(actor, token, otherEffect, attacker, mutableState))
        );
      } catch (e) {
        PersonaError.softFail(`Error trying to execute ${otherEffect.type} on ${actor.name}`, e);
      }
    }
    if (mutableState.theurgy != 0 && !actor.isShadow()) {
      await actor.modifyTheurgy(mutableState.theurgy);
    }
    if (mutableState.mpCost != 0 && !actor.isShadow()) {
      mutableState.mpCost *= mpmult;
      await (actor as PC).modifyMP(mutableState.mpCost);
    }
    return chained;
  }

  private static async _applyStatus (status: StatusEffect, actor : ValidAttackers, power: U<UsableAndCard>,  attacker : U<UniversalTokenAccessor<PToken>>, token : U<PToken>) : Promise<FinalizedCombatResult[]> {
    const statusAdd = await actor.addStatus(status);
    const chained : FinalizedCombatResult[] = [];
    if (!statusAdd) {return chained;}
    void actor.voicelines.onEvent("status-added" , {"statusAdded" : status.id});
    if (statusAdd && attacker && token && power?.isUsableType()) {
      chained.push(...this._resolveCombatStatus(token, attacker, status, power) );
    }
    if (statusAdd && token) {
      Hooks.callAll("onAddStatus", token, status);
      if (status?.duration?.dtype == "instant") {
        // console.log(`Setting timeout for ${status.id}`);
        setTimeout ( () => {
          // console.log(`Autoremoving ${status.id}`);
          void actor.removeStatus(status);
        }, ConsequenceApplier.INSTANT_STATUS_REMOVE_DELAY);
      }
    }
    return chained;
  }

  private static async _removeStatus (status: StatusEffectId | ActiveEffect["id"], actor : ValidAttackers, power: U<UsableAndCard>,  attacker : U<UniversalTokenAccessor<PToken>>, token : U<PToken>) : Promise<FinalizedCombatResult[]> {
    const statusRem = await actor.removeStatus(status);
    if (statusRem.length == 0) {return [];}
    const chained : FinalizedCombatResult[] = [];
    if (attacker && token && power?.isUsableType()) {
      for (const AE of statusRem) {
        for (const statusId of AE.statuses) {
          chained.push(...this._resolveRemoveStatus(token, attacker, statusId, power));
        }
      }
    }
    if (token) {
      for (const AE of statusRem) {
        for (const statusId of AE.statuses) {
          Hooks.callAll("onRemoveStatus", token, statusId);
        }
      }
    }
    return chained;
  }

  private static _resolveCombatStatus(targetToken: PToken, attacker: UniversalTokenAccessor<PToken>, status: StatusEffect, power: U<Usable>) : FinalizedCombatResult[] {
    const targetActor = targetToken.actor;
    const chained : FinalizedCombatResult[] = [];
    const attackerActor = PersonaDB.findToken(attacker)?.actor;
    if (!attackerActor) {
      if (status.id == "down") {
        console.log(`Bailing on calling inflict status trigger on ${status.id} due to no attackerActor provided`);
        return [];}
    }
    if (PersonaSettings.debugMode()) {
      console.log(`On inflict status: ${status.id} ${targetActor.name}`);
    }
    const sitPartial = {
      target: targetActor.accessor,
      triggeringCharacter: attackerActor.accessor,
      attacker: attackerActor.accessor,
      trigger : "on-inflict-status",
      usedPower: power?.accessor,
      statusEffect: status.id,
      triggeringUser: game.user,
    } as const;
    for (const SitUser of [attackerActor, targetActor]) {
      const situation : Situation =  {
        ...sitPartial,
        triggeringUser: game.user.id,
        user: SitUser.accessor,
      } as const satisfies TriggeredSituation.Select<"on-inflict-status">;
      const eff = (TriggeredEffect.onTrigger(situation, SitUser))
        .finalize()
        .emptyCheck() ;
      if (eff) {
        chained.push(eff);
      }
      //need to refactor this to use instant kill instead
      // if ((status.id == "curse" || status.id == "expel")) {
      //   const attackerToken = PersonaDB.findToken(attacker);
      //   chained.push(...await this.#onDefeatOpponent(targetToken, attackerToken));
      // }
    }
    return chained;
  }

  private static _resolveRemoveStatus (targetToken: PToken, attacker: UniversalTokenAccessor<PToken>, status: StatusEffectId, power: U<Usable>) : FinalizedCombatResult[] {
    const targetActor = targetToken.actor;
    const chained : FinalizedCombatResult[] = [];
    const attackerActor = PersonaDB.findToken(attacker)?.actor;
    console.log(`On remove status: ${status} ${targetActor.name}`);
    const sitPartial ={
      target: targetActor.accessor,
      triggeringCharacter: attackerActor.accessor,
      attacker: attackerActor.accessor,
      trigger : "on-remove-status",
      usedPower: power?.accessor,
      statusEffect: status,
      triggeringUser: game.user,
    } as const;
    for (const SitUser of [attackerActor, targetActor]) {
      const situation : Situation =  {
        ...sitPartial,
        triggeringUser: game.user.id,
        user: SitUser.accessor,
      } as const satisfies TriggeredSituation.Select<"on-remove-status">;
      const eff = (TriggeredEffect.onTrigger(situation, SitUser))
        .finalize()
        .emptyCheck() ;
      if (eff) {
        chained.push(eff);
      }
    }
    return chained;

  }

  private static async _applyDamage(actor: ValidAttackers, token: PToken | undefined, dmg: EvaluatedDamage, power: U<UsableAndCard>, attackerTokenAcc ?: UniversalTokenAccessor<PToken>) : Promise<FinalizedCombatResult[]> {
    const ret : FinalizedCombatResult[] = [];
    if (Number.isNaN(dmg.hpChange)) {
      PersonaError.softFail("NaN damage!");
      return [];
    }
    const attackerToken = PersonaDB.findToken(attackerTokenAcc);
    if (dmg.hpChange == 0) {return [];}
    if (dmg.hpChange < 0) {
      const attacker = attackerToken ? attackerToken.actor.accessor : undefined;
      const actorAcc = actor.accessor;
      const situation =  {
        user: actorAcc,
        usedPower: power?.accessor,
        triggeringCharacter: actorAcc,
        target: actorAcc,
        attacker,
        amt: -dmg.hpChange,
        damageType: dmg.damageType,
        triggeringUser: game.user.id,
      } as const;
      const preDamageSit = {
        ...situation,
        triggeringUser: game.user.id,
        trigger: "pre-take-damage",
      } as const satisfies TriggeredSituation.Select<"pre-take-damage"> & CheckParam<"pre-take-damage">;
      const preCancelChecks = CancelTrigger.cancelCheckWithCons(preDamageSit, actor);
      const preCR = preCancelChecks.CR.finalize();
      // const preCR = (TriggeredEffect.onTrigger(preDamageSit, actor)).finalize();
      ret.push(preCR);
      if (preCancelChecks.cancel) {return ret;}
      // if (preCR.hasCancelRequest()) {
      //   ret.push(preCR);
      //   return ret;
      // }
      const DamageSit= {
        ...situation,
        trigger: "on-damage",
      } as const;
      const CR = (TriggeredEffect .autoTriggerToCR(DamageSit, actor))
        ?.finalize();
      if (CR) { ret.push(CR);}
    }
    if (dmg.hpChange > 0) {
      const combat = PersonaCombat.combat;
      if (combat && !combat.isSocial) {
        await NavigatorVoiceLines.onTargetHeal(actor, combat, dmg.hpChange);
      }
    }
    if (power) {
      void this.floatingDamageNumbers(actor, dmg.hpChange);
      PersonaSFX.onDamage(token, dmg.hpChange, dmg.damageType, power);
      if (dmg.hpChange < 0) {
        await actor.voicelines.onEvent("take-damage", {
          usedPower: power.isUsableType() ? power : undefined,
          hpChange: dmg.hpChange,
          damageType: dmg.damageType,
        });
      }
    }
    if (token) {
      Hooks.callAll("onTakeDamage", token, dmg.hpChange, dmg.damageType);
    }
    const dmgReturn = await actor.modifyHP(dmg.hpChange);
    if (dmgReturn.killed && token)  {
      ret.push(... await this.#onDefeatOpponent(token, attackerToken));
    }
    // if (actor.hp <= 0 && token) {
    //   ret.push(... await this.#onDefeatOpponent(token, attackerToken));
    // }
    return ret;
  }

  static floatingDamageNumbers(actor: ValidAttackers, hpChange: number)  {
    const color = hpChange > 0 ? "green" : "red";
    PersonaAnimation.queue.addFloatingText(actor, {
      type: "sfx",
      priority: 0,
      sfxType: "floating-text",
      actionType: "standard",
      order: 3,
      text: String(Math.abs(hpChange)),
      applyTo: "target",
      fontFamily: "Almendra",
      fontSize: 38,
      strokeThickness: 4,
      color,
      source: undefined,
      owner: undefined,
      realSource: undefined
    } satisfies Sourced<OtherEffect> & {type: "sfx", sfxType: "floating-text"});
  }

  static async _applyOtherEffect(actor: ValidAttackers, _token: PToken | undefined, otherEffect: Sourced<OtherEffect>, attacker : U<UniversalTokenAccessor<PToken>>, mutableState: MutableActorState): Promise<FinalizedCombatResult[]> {
    switch (otherEffect.type) {
      case "expend-item": {
        if (!otherEffect.source) {
          PersonaError.softFail(`No item source type to expend`);
          return [];
        }
        const item = PersonaDB.find(otherEffect.source);
        if (!item) {
          PersonaError.softFail(`Couldn't find personal Item to expend`);
          return [];
        }
        if (item instanceof PersonaItem && item.isCarryableType()) {
          // const item = PersonaDB.find(otherEffect.source);
          if ( item.parent) {
            await item.parent.expendItem(item);
          }
          return [];
        }
        break;
      }
      case "set-flag":
        await actor.setEffectFlag(otherEffect);
        break;
      case "other-effect" :
        await this._applyExoticOtherEffect(actor, otherEffect);
        break;
      case "inspiration-cost":
        if (otherEffect.linkId) {
          await actor.social.spendInspiration(otherEffect.linkId, otherEffect.amount);
        }
        break;
      case "use-power":
        break;
      case "dungeon-action":
        await Metaverse.executeDungeonAction(otherEffect);
        break;
      case "alter-mp":
        switch (otherEffect.subtype) {
          case "direct":
            mutableState.mpCost += otherEffect.amount;
            break;
          case "percent-of-total":
            mutableState.mpCost += actor.mmp * (otherEffect.amount / 100);
            break;
          default:
            otherEffect.subtype satisfies never;
            // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
            PersonaError.softFail(`Bad subtype for Alter MP effect : ${otherEffect["subtype"]}`);
        }
        break;
      case "combat-effect":
        return await this._applyCombatEffect(otherEffect, actor, mutableState, attacker);
      case "alter-fatigue-lvl":
        await actor.alterFatigueLevel(otherEffect.amount);
        break;

      case "alter-variable": {
        const varCons = otherEffect;
        if (varCons.situation == undefined) {
          PersonaError.softFail("No situation present in variable alteration");
          break;
        }
        return await PersonaVariables.alterVariable(varCons, varCons.situation);
      }
      case "perma-buff":
        await actor.addPermaBuff(otherEffect.buffType, otherEffect.value ?? 0);
        break;
      case "gain-levels": {
        const {gainTarget, amount}=  otherEffect;
        if (!amount) {
          PersonaError.softFail(`can't award level, value is ${amount}`, otherEffect) ;
          break;
        }
        if (gainTarget == "persona" || gainTarget == "both") {
          await actor.persona().gainLevel(amount);
        }
        if (gainTarget == "actor" || gainTarget == "both") {
          await actor.gainLevel(amount);
        }
        void PersonaSFX.onLevelUp();
        break;
      }
      case "inventory-action":
          await this.resolveInventoryAction(actor, otherEffect);
        break;
      case "trigger-event-cons":
      case "raise-status-resistance":
      case "display-msg":
        break;
      case "sfx":
        this._applySFX(actor, otherEffect, attacker);
        break;
      default:
        otherEffect satisfies never;
    }
    return [];
  }

  private static _applySFX(actor: ValidAttackers, otherEffect: Sourced<OtherEffect> & {type: "sfx"}, attacker : U<UniversalTokenAccessor<PToken>> ) : void {
    switch (otherEffect.sfxType) {
      case "play-sound":
        PersonaAnimation.queue.addSound(otherEffect);
        break;
      case "play-animation": {
        const attackerTok = attacker ? PersonaDB.findToken(attacker): null;
        PersonaAnimation.queue.addAnimation(actor, attackerTok?.actor ?? null, otherEffect);
        break;
      }
      case "floating-text":
        PersonaAnimation.queue.addFloatingText(actor, otherEffect);
        break;
      default:
        otherEffect satisfies never;
        PersonaError.softFail("Invalid Type of otherEffect SFX type");
        Debug(otherEffect);
    }
  }

  private static async _applyExoticOtherEffect(actor: ValidAttackers, otherEffect: Sourced<OtherEffect> & {type: "other-effect"}) : Promise<void> {
    switch (otherEffect.otherEffect) {
      case "add-talent-to-list":
      case "add-power-to-list":
      case "add-creature-tag":
      case "search-twice":
      case "ignore-surprise":
        return;
      case "add-room-effect":
        await this.addRoomEffect(otherEffect);
        return;
      case "teach-power": {
        if (!actor.isPC() && !actor.isNPCAlly()) {
          break;
        }
        const persona = actor.persona();
        if (otherEffect.randomPower == false) {
          const power = PersonaDB.allPowers().get(otherEffect.id);
          if (power) {
            await persona.learnPower(power);
          }
        } else {
          await this.teachRandomPower(persona, otherEffect);
        }
        break;
      }
      case "grant-persona": {
        const shadow = PersonaDB.getActor(otherEffect.id);
        if (!shadow) {
          PersonaError.softFail(`Can't find shadow Id: ${otherEffect.id}`);
          break;
        }
        await this.grantPersona(actor, shadow);
        break;
      }
      case "swap-teammate-in-combat": {
        const oldAlly = PersonaDB.activePCParty()
        .find( x=> x.isNPCAlly());
        const newAlly = await Metaverse.chooseAlly();
        if (Metaverse.getPhase() != "combat") {
          return;
        }
        if (!oldAlly || !newAlly || newAlly == oldAlly) {
          PersonaError.softFail("Something went wrong with the selection");
          return;
        }
        await PersonaCombat.combat?.swapCharacter(oldAlly, newAlly);
        break;
      }
      case "flip-buffs": {
        const pairs : [StatusEffectId, StatusEffectId][] = [["attack-boost", "attack-nerf"], ["defense-boost", "defense-nerf"], ["damage-boost", "damage-nerf"]] as const;
        for (const pair of pairs) {
          const AE = actor.effects.find(eff=> eff.statuses.has(pair[0]) || eff.statuses.has(pair[1]));
          if (!AE) {
            continue;
          }
          const newStatus = AE.statuses.has(pair[0]) ? pair[1]: pair[0];
          const arr = Array.from(AE.statuses);
          console.log(`Flipping ${arr.join()} with ${newStatus}`);
          const newStatusData = statusMap.get(newStatus);
          if (!newStatusData) {continue;}
          await AE.update(
            {
              name: newStatusData.name,
              img: newStatusData.img,
              statuses: [newStatus]
            });
        }
      }
        break;
      default:
        otherEffect satisfies never;
    }
  }

  private static async grantPersona(actor: ValidAttackers, shadow: PersonaActor) {
    if (!shadow.isShadow()) {
      PersonaError.softFail("Can't execute on non-shadows");
      return;
    }
    if (shadow.isPersona() || shadow.isCompendiumEntry) {
      PersonaError.softFail("Can't execute on Personas or compendium entries", shadow.id);
      return;
    }
    if (!actor.isPC()) {
      PersonaError.softFail("Can't execute on non-PCs", actor.id);
      return;
    }
    const persona = await ActorConverters.toPersona(shadow, actor);
    if (persona) {
      if (await actor.personas.addPersona(persona)) {
        return;
      }
      await persona.delete();
    }
  }

  private static async teachRandomPower(persona: Persona, otherEffect: Sourced<OtherEffect> & {type: "other-effect", otherEffect: "teach-power", randomPower: true}) : Promise<void> {
    let condition : SourcedPrecondition = {
      type: "always",
      source: otherEffect.source,
      owner: otherEffect.owner,
      realSource: otherEffect.realSource,
    } satisfies SourcedPrecondition;
    if (otherEffect.criteria) {
      condition = {
        ...otherEffect.criteria,
        source: otherEffect.source,
        owner: otherEffect.owner,
        realSource: otherEffect.realSource,
      };
    }
    const highest = persona.highestPowerSlotUsable();
    const slot = condition != undefined ? undefined: highest;
    let safetyBreak = 0;
    while (true) {
      const power = TreasureSystem.randomPower({slot}, condition, {user: persona.source.accessor});
      if (!power) {
        PersonaError.softFail("Error trying to add random Power, couldn't find candidate (null result)");
        break;
      }
      if (!persona.knowsPowerInnately(power)) {
        await persona.learnPower(power);
        break;
      }
      if (++safetyBreak > 100) {
        PersonaError.softFail("Error trying to add random Power, couldn't find candidate (safety break)");
        break;
      }
    }

  }

  private static async resolveInventoryAction( actor: PersonaActor,  otherEffect: OtherEffect & {type: "inventory-action"}) : Promise<void> {
    const amount = "amount" in otherEffect && typeof otherEffect.amount == "number" ? otherEffect.amount ?? 1 : 1;
    switch (otherEffect.invAction) {
      case "add-item": {
        const item = PersonaDB.getItemById(otherEffect.itemId);
        if (!item) {
          PersonaError.softFail(`Can't find Item for add-item: ${otherEffect.itemId}`);
          break;
        }
        if (item.isCarryableType()) {
          await actor.addItem(item, amount);
        }
      }
        break;
      case "harvest-crops":
        if (actor.isPC() && actor.farming) {
          await actor.farming.harvestCrops();
        } else {
          ui.notifications.warn(`${actor.name} can't do farming`);
        }
        break;
      case "plant-crops": {
        if (actor.isPC() && actor.farming) {
          await actor.farming.plantCrop(otherEffect.cropId, otherEffect.amount, otherEffect.daysToGrow);
        } else {
          ui.notifications.warn(`${actor.name} can't do farming`);
        }
        break;
      }
      case "add-treasure": {
        if (!actor.isPCLike()) {break;}
        const treasureLevel = typeof otherEffect.treasureLevel == "number" ? otherEffect.treasureLevel ?? 0 : 0;
        const treasures = TreasureSystem.generate(treasureLevel, actor, otherEffect.treasureModifier ?? 0, otherEffect.minLevel ?? 0);
        for (const treasure of treasures) {
          await actor.addTreasureItem(treasure);
        }
        break;
      }
      case "remove-item": {
        const item = PersonaDB.getItemById(otherEffect.itemId);
        if (!item) {
          PersonaError.softFail(`Can't find Item for add-item: ${otherEffect.itemId}`);
          break;
        }
        if (!item.isCarryableType()) {
          PersonaError.softFail(`Can't remove non-carryable type: ${item.name}`);
          break;
        }
        await actor.expendItem(item,amount);
        break;
      }
      case "add-card-item":
        await actor.addTreasureItem(otherEffect.treasureItem);
        break;
      case "steal-food": {
        ui.notifications.notify(`Steal ${otherEffect.amount} food from ${actor.name}`);
        for (let i = otherEffect.amount ; i > 0; --i) {
          const items = actor.inventory
            .filter( x=> x.hasTag(["food", "drink"], null))
            .map ( x=> ({
              item: x,
              weight: x.amount
            })
            );
          const choice = weightedChoice(items);
          if (choice) {
            console.log(`deleted 1 ${choice.name}`);
            await actor.removeItem(choice, 1);
          }
          if (!choice) {
            PersonaError.softFail("Cant find food or drink to steal");
          }
        }
        break;
      }
      default:
        otherEffect satisfies never;
        break;
    }
  }

  static async applyGlobalEffect (eff: Sourced<OtherEffect>) {
    switch (eff.type) {
      case "dungeon-action":
        await Metaverse.executeDungeonAction(eff);
        break;
        // case "play-sound": {
        //   const promise  = PersonaSounds.playFile(eff.soundSrc, eff.volume ?? 1.0);
        //   if (eff.waitUntilFinished) {
        //     await promise;
        //   }
        //   break;
        // }
      case "display-msg": {
        if (!eff.newChatMsg) {break;}
        const html = eff.msg;
        const speaker : Foundry.ChatSpeakerObject = {
          alias: "System"
        };
        await ChatMessage.create( {
          speaker,
          content: html,
          style: CONST?.CHAT_MESSAGE_STYLES.OTHER,
        });
        break;
      }
      case "alter-variable": {
        const varCons = eff;
        if (varCons.situation == undefined) {
          PersonaError.softFail("No situation present in variable alteration", varCons);
          break;
        }
        await PersonaVariables.alterVariable(varCons, varCons.situation);
        break;
      }
      case "sfx":
        if (eff.sfxType == "play-sound") {
          PersonaAnimation.queue.addSound(eff);
        }
        break;
      case "other-effect":  {
        if (eff.otherEffect == "add-room-effect") {
          await this.addRoomEffect(eff);
        }
        break;
      }
      default: {
        const msg = `Unhandled Global Effect ${eff.type}`;
        if (PersonaSettings.debugMode()) {
          PersonaError.softFail(msg, eff);
        } else {
          console.warn(msg);
          Debug(eff);
        }
      }

    }
  }

  static resolveRoomEffect(otherEffect: OtherEffect & {type: "other-effect", otherEffect: "add-room-effect"}) : U<RoomEffect> {
    if (!otherEffect.randomEffect) {
      const mod = PersonaDB.getRoomModifiers()
        .find (eff=> eff.id == otherEffect.roomEffectId);
      if (!mod) {
        PersonaError.softFail(`Can't find room effect otherEffect.roomEffectId}`, otherEffect);
      }
      return mod;
    } else {
      const group = otherEffect.roomEffectGroup;
      if (!group) {
        PersonaError.softFail(`No Random effect group provided in Othereffect`, otherEffect);
        return undefined;
      }
    const groupEffects = PersonaDB.getRoomModifiers()
      .filter (x=> x.system.effect_group == group);
      if (groupEffects.length == 0) {
        PersonaError.softFail(`Random Effect group has no members: ${group}`, otherEffect);
        return undefined;
      }
      const region = Metaverse.getRegion();
      if (!region) {
        PersonaError.softFail(`No region can't add room effect`, otherEffect);
        return undefined;
      }
      const regionEffects = region.personalRoomEffectsOnly();
      const selected = groupEffects
        .filter( x=> !regionEffects.some( y=> x == y));
      return randomSelect(selected);
    }
  }

  static async addRoomEffect( otherEffect: OtherEffect & {type: "other-effect", otherEffect: "add-room-effect"}) {
    const mod = this.resolveRoomEffect(otherEffect);
    if (!mod) {
      return;
    }
    if (Metaverse.getPhase() == "downtime") {
      PersonaError.softFail("Can't add room traits while in downtime");
      return;
    }
    const region = Metaverse.getRegion();
    if (!region) {
      PersonaError.softFail("No region to add room effect to");
      return;
    }
    try {
      await Metaverse.getRegion()?.addRoomModifier(mod);
      if (PersonaCombat.combat) {
        await PersonaCombat.combat.addRoomEffect(mod);
      }
      await Logger.sendToChat(`${mod.name} added to ${region.name}: ${mod.description}`);
    } catch (e) {
      PersonaError.softFail(e as Error);
    }
  }

  static async _applyCombatEffect(effect: OtherEffect & {type: "combat-effect"}, actor: ValidAttackers, mutableState: MutableActorState, attacker : U<UniversalTokenAccessor<PToken>>) :Promise<FinalizedCombatResult[]> {
    switch (effect.combatEffect) {
      case "auto-end-turn":
        if (PersonaCombat.combat
          && actor == game.combat?.combatant?.actor
        ) {
          //this was bugggin out for some reason
          //TODO: remplace this with a combatnat based solution
          // await PersonaCombat.combat.setForceEndTurn(true);
        }
        break;
      case "alter-energy":
        if (actor.isShadow()) {
          await actor.alterEnergy(effect.amount);
        }
        break;
      case "scan":
        if (actor.isShadow()) {
          if (effect.downgrade == false) {
            await actor.increaseScanLevel(effect.amount);
            const token = PersonaCombat.combat?.getCombatantsByActor(actor).at(0)?.token;
            if (token) {
              void PersonaSFX.onScan(token as PToken, effect.amount);
            }
          } else {
            await actor.decreaseScanLevel(effect.amount ?? 0);
          }
        }
        break; // done elsewhere for local player

      case "alter-theurgy": {
        const multiplier = actor.persona().getBonuses("theurgy-gain-multiplier").total(actor,"percentage");
        const amt = effect.amount > 0 ? effect.amount * multiplier : effect.amount;
        switch (effect.subtype) {
          case "direct":
            mutableState.theurgy += amt;
            break;
          case "percent-of-total":
            mutableState.theurgy += actor.mmp * (amt / 100);
            break;
          default:
            effect.subtype satisfies never;
            // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
            PersonaError.softFail(`Bad subtype for Alter Theurgy effect : ${effect["subtype"]}`);
        }
        break;
      }
      case "extraTurn":
        break;
      case "damage": {
        switch (effect.damageSubtype) {
          case "set-to-const":
            await actor.setHP(effect.amount);
            break;
          case "set-to-percent": {
            const newhp = effect.amount * actor.mhp;
            await actor.setHP(newhp);
            break;
          }
        }
        break;
      }
      case "addStatus":
      case "removeStatusBySubtag":
      case "removeStatus":
      case "extraAttack":
        break;
      case "apply-recovery" :
        await actor.spendRecovery(null);
        break;
        //handled elsewhere by other code
      case "set-cooldown": {
        const power = actor.powers.find( pwr=> pwr.id == effect.powerId);
        if (!power) {
          PersonaError.softFail(`Can't find Power id on ${actor.name}: ${effect.powerId} to apply cooldown`);
          break;
        }
        const duration : StatusDuration = {
          dtype: "X-rounds",
          anchorHolder: undefined,
          amount: Math.clamp(effect.durationRounds -1, 0, 10),
        };
        await actor.addPowerCooldown(power, duration);
        break;
      }
      case "add-power-tag-to-attack":
        //this is handled elsewhere
        break;
      case "escape-combat": {
        const combat = PersonaCombat.combat;
        if (!combat) {break;}
        //we don't wait here we just let it go due to some issues with  removing a combatant in middle of resolving a result.
        void combat.removeFromCombat(actor);
        break;
      }
      case "summon": {
        const combat = PersonaCombat.combat;
        if (!combat || combat.isSocial) {break;}
        const shadow = PersonaDB.getActorById(effect.shadowId);
        if (!shadow || !shadow.isShadow()) {break;}
        await combat.summon(shadow);
        break;
      }
      case "instant-kill": {
        const attackerToken = PersonaDB.findToken(attacker);
        const targetToken = PersonaCombat.combat?.getCombatantsByActor(actor).at(0)?.token;
        const situation = {
          trigger : "check-instant-kill",
          attacker: attackerToken?.actor.accessor,
          target: actor.accessor,
          user: actor.accessor,
          triggeringCharacter: actor.accessor,
          triggeringUser: game.user.id,
        } as const satisfies Situation;
        if (CancelTrigger.cancelCheck(situation, actor)) {
          break;
        }
        await actor.setHP(0);
        if (targetToken) {
          return await this.#onDefeatOpponent(targetToken as PToken, attackerToken);
        }
        break;
      }
      case "set-as-interrupt-combatant":
        await PersonaCombat.combat?.setInterruptCombatant(actor);
        ui.notifications.notify("setting interrupt combatant");
        break;
      default:
        effect satisfies never;
        break;
    }
    return [];
  }

  static async #onDefeatOpponent(target: PToken, attacker ?: U<PToken>) : Promise<FinalizedCombatResult[]> {
    const combat = PersonaCombat.combat;
    if (!combat) {return [];}
    await combat.markTokenDefeated(target);
    const attackerActor = attacker?.actor;
    const ret : FinalizedCombatResult[] = [];
    if (attackerActor) {
      const situation: Situation = {
        trigger: "on-kill-target",
        triggeringCharacter: attackerActor.accessor,
        attacker: attacker.actor.accessor,
        target: target.actor.accessor,
        user: attackerActor.accessor,
        triggeringUser: game.user.id,
      };
      for (const comb of combat.combatants) {
        if (!comb.actor) {continue;}
        situation.user = comb.actor.accessor;
        ret.push((TriggeredEffect.onTrigger(situation, comb.actor)).finalize());
      }
    }
    void NavigatorVoiceLines.onTargetKilled(target.actor, combat);
    return ret;
  }

} //end of class

type MutableActorState = {
  mpCost: number,
  theurgy: number,
};
