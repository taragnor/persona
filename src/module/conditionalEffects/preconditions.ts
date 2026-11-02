import { TarotCard } from "../../config/tarot.js";
import { ConsequenceAmount } from "../../config/consequence-types.js";
import { SceneClock } from "../exploration/scene-clock.js";
import { NumberOfOthersWithComparison } from "../../config/numeric-comparison.js";
import { CombatResultComparison } from "../../config/numeric-comparison.js";
import { PersonaVariables } from "../persona-variables.js";
import { PersonaScene } from "../persona-scene.js";
import { AttackResult } from "../combat/combat-result.js";
import { PersonaSettings } from "../../config/persona-settings.js";
import { PersonaSocial } from "../social/persona-social.js";
import { MultiCheckOrSingle, NonDeprecatedPrecondition, SOCIAL_LINK_OR_TAROT_OTHER } from "../../config/precondition-types.js";
import { SocialLinkIdOrTarot } from "../../config/precondition-types.js";
import { MultiCheck } from "../../config/precondition-types.js";
import { UserComparisonTarget } from "../../config/precondition-types.js";
import { ProgressClock } from "../utility/progress-clock.js";
import { DamageType, DamageTypesPlusAffinity } from "../../config/damage-types.js";
import { RESIST_STRENGTH_LIST } from "../../config/damage-types.js";
import { PersonaCalendar } from "../social/persona-calendar.js";
import { BooleanComparisonPC } from "../../config/boolean-comparison.js";
import { PToken } from "../combat/persona-combat.js";
import { ConditionTarget } from "../../config/precondition-types.js";
import { PersonaActor } from "../actor/persona-actor.js";
import { Metaverse } from ".././metaverse.js";
import { PersonaDB } from ".././persona-db.js";
import { PersonaError } from ".././persona-error.js";
import { StatusEffectId } from "../../config/status-effects.js";
import { PersonaCombat } from "../combat/persona-combat.js";
import {ConsequenceAmountResolver} from "../conditionalEffects/consequence-amount.js";
import {PreconditionConverter} from "../migration/convertPrecondition.js";
import {ConditionalEffectC, EffectOwnershipData} from "../conditionalEffects/conditional-effect-class.js";
import {ResolvedActorChange} from "../combat/finalized-combat-result.js";
import {PersonaItem} from "../item/persona-item.js";
import {CombatEngine} from "../combat/combat-engine.js";
import {PersonaAE} from "../persona-ae.js";
import {Persona} from "../persona-class.js";
import {PowerTag} from "../../config/power-tags.js";
import {checkSituationProp} from "../../config/situation.js";
import {PreconditionC} from "./precondition-class.js";
import {TagManager} from "../tag-manager.js";

/** @deprecated Use ConditionalEffectC.getActiveConsequences instead */
export function getActiveConsequences(condEffect: ConditionalEffectC, situation: Situation) : ConditionalEffectC["consequences"] {
  return condEffect.getActiveConsequences(situation);
}

export function testPreconditions(conditionArr: readonly PreconditionContainerClass[], situation: Situation) : boolean;
export function testPreconditions(conditionArr: readonly NonDeprecatedPrecondition[], situation: Situation, ownershipInfo: EffectOwnershipData) : boolean;
export function testPreconditions(conditionArr: readonly (PreconditionContainerClass | NonDeprecatedPrecondition)[], situation: Situation, ownershipInfo?: EffectOwnershipData) : boolean {
  try {
    return conditionArr.every( condition => {
      const cond = condition instanceof PreconditionC ? condition.cond : condition;
      return testPrecondition(cond, situation, "ownershipInfo" in condition ? condition.ownershipInfo : ownershipInfo!);
    });
  } catch (e) {
    if (e instanceof Error) {
      PersonaError.softFail(e.toString(), e, conditionArr, situation);
    }
    return false;
  }
}

export function testPrecondition (condition: PreconditionType, situation: Situation, ownershipInfo: EffectOwnershipData) : boolean {
  switch (condition.type) {
    case "numeric":
      return numericComparison(condition, situation, ownershipInfo);
    case "boolean":
      return booleanComparison(condition, situation, ownershipInfo);
    case "on-trigger":
      return triggerComparison(condition, situation, ownershipInfo);
    case "save-versus":
      if (!("saveVersus" in situation) || !situation.saveVersus) { return false; }
      return situation.saveVersus == condition.status;
    case "is-hit": {
      //deliberate duplication
      return CombatEngine.isAnyHit(situation) == condition.booleanState;
    }
    case "never":
      return false;
    case "disable-on-debug":
      if (PersonaSettings.debugMode() == true) {
        return false;
      } else {return true;}
    case "diagnostic": {
      if (PersonaSettings.debugMode()) {
        // eslint-disable-next-line no-debugger
        debugger;
      }
      return true;
    }
    case "always":
      return true;
    case "miss-all-targets":
      return false; //placeholder
    default:
      condition satisfies never;
      PersonaError.softFail(`Unexpected Condition: ${(condition as Precondition)?.type}`);
      return false;
  }
}

function numericComparison(condition: PreconditionType & {type : "numeric"}, situation: Situation, ownershipInfo: EffectOwnershipData ) : boolean {
  let target: number;
  let testCase = ("num" in condition) ? condition.num : 0;
  switch (condition.comparisonTarget) {
    case "natural-roll":
      if (!checkSituationProp(situation, "naturalRoll")) {
        return false; };
      target = situation.naturalRoll;
      break;
    case "activation-roll":
      if (!checkSituationProp(situation, "naturalRoll")) {
        return false; };

      if (!situation?.rollTags?.includes("activation"))
      {return false;}
      target = situation.naturalRoll;
      break;
    case "total-roll":
      if (!checkSituationProp(situation, "rollTotal")) {
        return false; };
      if (situation.rollTotal == undefined)
      {return false;}
      target = situation.rollTotal;
      break;
    case "talent-level": {
      if (!checkSituationProp(situation, "user")) {
        return false; };
      if (!situation.user) {return false;}
      const user = PersonaDB.findActor(situation.user);
      const sourceItem = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source) : undefined;
      const id = sourceItem && sourceItem instanceof PersonaItem ? sourceItem.id : undefined;
      if (!id || !user) {
        return false;
      }
      if (!user.isValidCombatant()) {return false;}
      target = user.persona().getTalentLevel(id);
      break;
    }
    case "social-link-level": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!situation.user) {return false;}
      const actor = PersonaDB.findActor(situation.user);
      if (condition.socialLinkIdOrTarot == "SLSource"){
        return true;
      }
      if (!actor  || actor.isShadow()) {return false;}
      const socialLink = getSocialLinkTarget(condition.socialLinkIdOrTarot, situation, ownershipInfo.source);
      if (!socialLink) {
        target = 0;
        break;
      }
      target = actor.social.getSocialSLWith(socialLink);
      break;
    }
    case "student-skill": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!situation.user) {return false;}
      const actor = PersonaDB.findActor(situation.user);
      if (actor.system.type != "pc") {return false;}
      target = actor.system.skills[condition.studentSkill!];
      break;
    }
    case "character-level": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!situation.user) {return false;}
      const actor = PersonaDB.findActor(situation.user);
      if (!actor) { return false;}
      target = actor.level;
      break;
    }
    case "has-resources": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!situation.user) {return false;}
      const actor = PersonaDB.findActor(situation.user);
      if (actor.system.type != "pc") {return false;}
      target = actor.system.money;
      break;
    }
    case "resistance-level" : {
      if (!checkSituationProp(situation, "usedPower")) { return false; };
      if (!checkSituationProp(situation, "attacker")) { return false; };
      const subject = getSubjectActors(condition, situation as Situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      testCase = RESIST_STRENGTH_LIST.indexOf(condition.resistLevel);
      let element : DamageType = condition.element;
      if (element == "by-power") {
        const power = PersonaDB.findItem(situation.usedPower);
        if (power.isCardItem()) {return false;}
        const attacker = PersonaDB.findActor(situation.attacker);
        if (!attacker.isValidCombatant()){ return false;}
        element = power.getDamageType(attacker);
        if (element == "healing" || element == "untyped" || element == "all-out" || element =="none" ) {return false;}
      }
      if (!subject.isValidCombatant()) {return false;}
      const targetResist = subject.persona().resists[element]?? "normal";
      target = RESIST_STRENGTH_LIST.indexOf(targetResist);
      testCase = RESIST_STRENGTH_LIST.indexOf(condition.resistLevel);
      break;
    }
    case "status-resistance-level": {
      const subject = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject || subject.isNPC()) {return false;}
      let statusId : StatusEffectId ;
      if (condition.status == "triggering") {
        if (!checkSituationProp(situation, "statusEffect")) {return false;}
        statusId = situation.statusEffect;
      } else {
        statusId = condition.status;
      }
      if (!subject.isValidCombatant()) {return false;}
      const targetResist = subject.persona().statusResist(statusId);
      target = RESIST_STRENGTH_LIST.indexOf(targetResist);
      testCase = RESIST_STRENGTH_LIST.indexOf(condition.resistLevel);
      break;
    }
    case "health-percentage": {
      const subject = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      target = (subject.hp / subject.mhpEstimate) * 100;
      break;
    }
    case "magic-percentage": {
      const subject = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      target = (subject.hp / subject.mmp) * 100;
      break;
    }
    case "clock-comparison": {
      const clock = ProgressClock.getClock(condition.clockId);
      if (!clock) {return false;}
      target = clock.amt;
      break;
    }
    case "energy": {
      const subject = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      if (!subject.isShadow()) {return false;}
      target = subject.system.combat.energy.value;
      break;
    }
    case "socialRandom": {
      if (
        !("socialRandom" in situation) ||
        situation.socialRandom == undefined
      ) {
        return false;
      }
      target = situation.socialRandom;
      break;
    }
    case "itemCount": {
      const arr = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo);
      if (arr.length == 0) {return false;}
      target = arr.reduce( (acc,subject) => {
        const item = PersonaDB.getItemById(condition.itemId);
        if (!item) {return acc;}
        return acc + subject.items.contents
          .reduce( (a,x) => (x.name == item.name && ("amount" in x.system))
            ? (a + x.system.amount)
            : a
            , 0);
      }, 0);
      break;
    }
    case "inspirationWith": {
      const subject = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      const link = getSocialLinkTarget(condition.socialLinkIdOrTarot, situation, ownershipInfo.source);
      if (!link) {return false;}
      target = subject.social.getInspirationWith(link, true);
      break;
    }
    case "opening-roll": {
      if (!checkSituationProp(situation, "naturalRoll")) { return false; };
      if (!situation.rollTags?.includes("opening")) {return false;}
      target = situation.naturalRoll;
      break;
    }
    case "links-dating": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!checkSituationProp(situation, "attacker")) { return false; };
      const subjectAcc = situation.user ?? situation.attacker;
      if (!subjectAcc) {return false;}
      const subject = PersonaDB.findActor(subjectAcc);
      if (!subject) {return false;}
      if ( subject.system.type != "pc") {target= 0; break;}
      target= subject.system.social
      .filter( x=> x.isDating || x.relationshipType == "DATE")
      .length;
      break;
    }
    case "round-count": {
      if (!PersonaCombat.combat) {return false;}
      target = PersonaCombat.combat.round ?? -1;
      break;
    }
    case "total-SL-levels": {
      const subject : PersonaActor | undefined = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!subject) {return false;}
      let targetActor : SocialLink | undefined = undefined;
      switch (subject.system.type) {
        case "tarot":
        case "shadow":
          break;
        case "npcAlly": {
          const proxy = (subject as NPCAlly).getNPCProxyActor();
          if (!proxy) {break;}
          targetActor = proxy;
          break;
        }
        case "pc": case "npc":
          targetActor = subject as PC | NPC;
          break;
        default:
          subject.system satisfies never;
          return false;
      }
      if (!targetActor) {target =0; break;}
      target = PersonaDB.PCs()
      .reduce( (acc, pc) => acc + pc.getSocialSLWith(targetActor), 0);
      break;
    }
    case "progress-tokens-with": {
      if (!checkSituationProp(situation, "user")) { return false; };
      if (!checkSituationProp(situation, "attacker")) { return false; };
      const targetActor = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!targetActor || !targetActor.isSocialLink()) {
        return false;
      }
      const subjectAcc = situation.user ?? situation.attacker;
      if (!subjectAcc) {return false;}
      const subject = PersonaDB.findActor(subjectAcc);
      if (!subject.isPC()) {return false;}
      target = subject.social.getSocialLinkProgress(targetActor.id);
      break;
    }

    case "combat-result-based": {
      const res = combatResultBasedNumericTarget(condition, situation) ;
      if (typeof res == "boolean") {return res;}
      target= res;
      break;
    }
    case "num-of-others-with": {
      const res  =  numberOfOthersWithResolver(condition, situation, ownershipInfo);
      if (typeof res == "boolean") {return res;}
      target = res;
      break;
    }
    case "variable-value": {
      let val: number | undefined;
      if (condition.varType == "actor") {
        const subject = getSubjectActors(condition, situation, "applyTo", ownershipInfo)[0];
        if (subject == undefined) {return false;}
        const reqCondition = {
          ...condition,
          actor:subject.accessor,
        };
        val = PersonaVariables.getVariable(reqCondition, situation);
      } else {
        if (condition["varType"] == undefined) {
          //@ts-expect-error error fixing
          condition.varType = "social-temp";
        }
        val = PersonaVariables.getVariable(condition,{});
      }
      if (val == undefined) {return false;}
      target = val;
      break;
    }
    case "scan-level": {
      const targetActor = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!targetActor || !targetActor.isValidCombatant()) {return false;}
      target = targetActor.persona().scanLevelRaw;
      break;
    }
    case "advanced-number": {
      const source = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source): undefined;
      const owner = ownershipInfo.owner ? PersonaDB.find(ownershipInfo.owner) : undefined;
      const ownersList = owner ? [owner]
      : source?.parent instanceof PersonaActor
      && source.parent.isValidCombatant()
      ? [source.parent.accessor]
      : [];
      const actorOwner = ownersList.at(0);
      const situationN= {
        actorOwner,
        ...situation,
      };
      const sourced = {
        ...ownershipInfo,
        ...condition.comparisonVal,
      };
      const resolved = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situationN);
      if (resolved == undefined) {return false;}
      target = resolved;
      break;
    }
    default:
      condition satisfies never;
      PersonaError.softFail(`Unknown numeric comparison type ${(condition as Record<string, string>)["comparisonTarget"]}`);
      return false;
  }

  const resolvedNum = resolveTestCase(testCase, condition, situation, ownershipInfo);
  if (resolvedNum == null) {return false;}
  testCase = resolvedNum;

  switch (condition.comparator) {
    case "!=" : return target != testCase;
    case "==" : return target == testCase;
    case ">=": return target >= (testCase ?? Infinity);
    case ">": return target > (testCase ?? Infinity) ;
    case "<": return target < (testCase ?? -Infinity);
    case "<=": return target <= (testCase ?? -Infinity);
    case "odd": return target % 2 != 0;
    case "even": return target % 2 == 0;
    case "range": return target >= testCase && target <= condition.high;
    default: {
      condition satisfies undefined;
      PersonaError.softFail(`Undefined comparison comparator operator: ${(condition as GenericObject).comparator as string}`);
      Debug(condition);
      return false;
    }
  }
}

function resolveTestCase(testCase: ConsequenceAmount , _condition: NonDeprecatedPrecondition, situation: Situation, ownershipInfo: EffectOwnershipData) : N<number> {
  if (typeof testCase != "number") {
    let source : U<UniversalAccessorTypes> = undefined;
    let owner : U<PersonaActor> = undefined;
    try {
      source = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source): undefined;
    }  catch  {
      source = undefined;
    }
    try {
      owner = ownershipInfo.owner ? PersonaDB.find(ownershipInfo.owner) : undefined;
    } catch {
      owner=undefined;
    }
    const ownersList = owner
      ? [owner]
      : source?.parent instanceof PersonaActor
      && source.parent.isValidCombatant()
      ? [source.parent.accessor]
      : [];
    const sourced = {
      ...ownershipInfo,
      // source: condition.source,
      // owner: condition.owner,
      // realSource: condition.realSource,
      ...testCase,
    };
    const situationN = {
      actorOwner: ownersList.at(0),
      ...situation,
    };
    const resolvedCA = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situationN);
    if (resolvedCA == undefined) {return null;}
    return resolvedCA;
  }
  return testCase;
}

export function combatResultBasedNumericTarget(condition: CombatResultComparison, situation: Situation): number | boolean {
  const invert = condition.invertComparison ?? false;
  let resultCompFn : (atk: AttackResult) => boolean = (_atk) => true;
  let changeCompFn: (  changes: ResolvedActorChange<ValidAttackers>) => boolean = () => true;
  switch (condition.resultSubtypeComparison) {
    case "total-hits":
      resultCompFn = function(atk: AttackResult) {
        return atk.result == "hit" || atk.result == "crit";
      };
      break;
    case "total-knocks-down":
      changeCompFn = function(change) {
        return Boolean(change.addStatus.find( x=> x.id == "down"));
      };
      break;
    default:
      condition.resultSubtypeComparison satisfies never;
      return false;
  }
  if (!("combatResult" in situation)) {
    return false;
  }
  let count = 0;
  for (const { atkResult, changes } of (situation?.combatResult?.attacks ?? [])) {
    const target = PersonaDB.findToken(atkResult.target!);
    const targetChanges = changes.filter( c=> {
      const changed = PersonaDB.findActor(c.actor);
      return changed == target.actor;
    });
    const changePass = targetChanges.some( change=>changeCompFn (change));
    let res = resultCompFn(atkResult) && changePass;
    res = invert ? !res : res;
    if (res) {count += 1;}
  }
  return count;
}

function triggerComparison(condition: PreconditionType & {type: "on-trigger"}, situation: Situation, ownershipInfo: EffectOwnershipData) : boolean {
  if (!("trigger" in situation)) {return false;}
  if (condition.trigger != situation.trigger) {return false;}
  switch (condition.trigger) {
    case "on-attain-tarot-perk":
      if (!("tarot" in situation)) {return false;}
      return condition.tarot == situation.tarot;
    case "on-remove-status":
    case "on-inflict-status":
      if (!("statusEffect" in situation) || situation.statusEffect == undefined) {return false;}
      if (condition.status == "triggering") {
        return true;
      }
      return multiCheckContains(condition.status, [situation.statusEffect]);
    case "pre-inflict-status":
      if (!("statusEffect" in situation) || situation.statusEffect == undefined) {return false;}
      if (condition.status == "triggering") { return true; }
      return multiCheckContains(condition.status, [situation.statusEffect]);
    case "start-turn":
      return true;
    case "on-combat-end-dual":
    case "on-combat-start-dual":
    case "on-enter-region-dual":
    case "on-metaverse-turn-dual": {
      //differentiate global situations from nonglobal
      const globalSit = "global" in situation? situation.global : false;
      return (globalSit == condition.global);
    }
    case "exit-metaverse":
    case "enter-metaverse":
    case "on-use-power":
    case "on-kill-target":
    case "on-damage":
    case "end-turn":
    case "on-search-end":
    case "on-event-end":
    case "on-event-start":
    case "on-open-door":
    case "on-active-scene-change":
    case "on-equip-check":
    case "pre-take-damage":
    case "on-power-usage-check":
    case "get-added-power-tags":
    case "on-social-turn-start":
    case "on-start-social-card":
    case "on-end-social-card":
    case "check-legal-target":
    case "on-attack-nullified":
    case "check-nullify-attack":
    case "check-persona-switch":
    case "check-social-powers":
    case "check-instant-kill":
    case "on-switch-persona":
      return true;
    case "on-clock-change":
    case "on-clock-tick":
      if (!("triggeringClockId" in situation)) {
        return false;
      }
      return situation.triggeringClockId == condition.triggeringClockId;
    case "on-clock-overflow-dual": {
      if (!("triggeringClockId" in situation)
        ||  situation.triggeringClockId != condition.triggeringClockId) {
        return false;
      }
      const globalSit = "global" in situation? situation.global : false;
      return (globalSit == condition.global);
    }
      // case "on-enter-region":
    case "on-presence-check":
      if (!("triggeringRegionId" in situation)) {
        return false;
      }
      return true;
    case "on-roll":
      return true;
    case "on-active-effect-end":
    case "on-active-effect-time-out": {
      if (situation.trigger != condition.trigger) {return false;}
      const effect = PersonaDB.findAE(situation.activeEffect);
      if (!effect) {return false;}
      switch (condition.timeoutTarget) {
        case "status":
          return effect.statusId == condition.statusId;
        case "self": {
          const source = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source) : undefined;
          if (source instanceof PersonaItem && source.isTag() && source.system.tagType == "status") {
            //not the greatest way ot handle this but shoould suffice
            return (effect.getLinkedTags().includes(source));
          }
          if (! (source instanceof PersonaAE)) { return false;}
          return effect == source;
        }
        case "flag":
          return effect.flagId == condition.flagId;
        default:
          condition satisfies never;
          return false;
      }
    }
    case "on-variable-change": {
      if (situation.trigger != condition.trigger) {return false;}
      if (situation.variableId  != condition.variableId
        || situation.varType != condition.varType) {
        return false;
      }
      return true;
      //NOTE: may not be checking perfectly for actor vars since it never checks the actual actor/user
    }
    default:
      condition satisfies never;
      return false;
  }
}

/** returns undefined in case of a state that just shouldn't be analzyed at all*/
function getBoolTestState(condition: PreconditionType & {type: "boolean"}, situation: Situation, ownershipInfo: EffectOwnershipData): boolean | undefined {
  switch(condition.boolComparisonTarget) {
    // case "is-shadow": {
    //   const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
    //   if (!arr) {return undefined;}
    //   return arr.some( target => {
    //     const targetActor = target instanceof PersonaActor ? target : target.actor;
    //     return targetActor.isShadow();
    //   });
    // }
    // case "is-pc": {
    //   const targets = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo);
    //   if (!targets) {return undefined;}
    //   return targets.some( target => target.isRealPC());
    // }
    case "has-tag": {
      return hasTagConditional(condition, situation, ownershipInfo);
    }
    // case "has-status" : {
    //   const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
    //   if (!arr) {return undefined;}
    //   return arr.some( target => {
    //     const targetActor = target instanceof PersonaActor ? target : target.actor;
    //     if (typeof condition.status == "string") {
    //       return (targetActor.statuses.has(condition.status));
    //     } else {
    //       return Object.entries(condition.status)
    //         .filter( ([_, val]) => val== true)
    //         .some( ([sname,_]) => targetActor.statuses.has(sname as StatusEffectId));
    //     }
    //   });
    // }
    case "flag-state": {
      const targetActors= getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo);
      if (targetActors.length == 0) {return undefined;}
      return targetActors
      .some ( a=> a.getFlagState(condition.flagId));
    }

    // case "is-same-arcana": {
    //   if (!checkSituationProp(situation, "attacker")) { return undefined; };
    //   const actor = PersonaDB.findActor<SocialLink | ValidAttackers>(situation.attacker);
    //   const targetActor = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo)[0];
    //   if (!targetActor) {return undefined;}
    //   return actor.system.tarot == targetActor.system.tarot;
    // }

    // case "target-owner-comparison": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   const target2 = getSubjectActors(condition, situation, "conditionTarget2", ownershipInfo)[0];
    //   if (!target || !target2) {return undefined;}
    //   return target == target2;
    // }
    case "weather-is": {
      const weather = PersonaCalendar.getWeather();
      const comparison = condition.weatherComparison;
      if (typeof comparison == "string") {
        return comparison == weather;
      }
      return comparison[weather] ?? false; 
    }

    case "weekday-is": {
      const weekday = PersonaCalendar.calendar.getCurrentWeekday();
      return condition.days[weekday];
    }

    // case "social-target-is": {
    //   const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
    //   if (!arr) {return undefined;}
    //   return arr.some( target => {
    //     const desiredActor = getSocialLinkTarget(condition.socialLinkIdOrTarot, situation, ownershipInfo.source);
    //     return target == desiredActor;
    //   });
    // }

    // case "social-target-is-multi": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   if (!target) { return undefined; }
    //   const actors= multiCheckToArray(condition.socialLinkIdOrTarot) as SocialLinkIdOrTarot[];
    //   return actors.some(actor => getSocialLinkTarget(actor, situation, ownershipInfo.source) == target);
    // }

    // case "shadow-role-is": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   if (!target) {return undefined;}
    //   if (!target.isShadow()) {return false;}
    //   if (typeof condition.shadowRole == "string") {
    //     return target.hasRole(condition.shadowRole);
    //   }
    //   return multiCheckContains(condition.shadowRole, target.shadowRoles);
    // }

    case "active-scene-is": {
      const scene = game.scenes.active;
      if (!scene) {return false;}
      return scene.id == condition.sceneId;
    }

    case "is-gm": {
      const user = getUser(condition.userComparisonTarget, situation);
      return user?.isGM ?? undefined;
    }

    // case "has-item-in-inventory": {
    //   const targets = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo);
    //   if (!targets) {return undefined;}
    //   const itemList = targets.flatMap( target=> condition.equipped
    //     ? target.equippedItems()
    //     : target.items.contents);
    //   switch (condition.itemCheck) {
    //     case undefined:
    //     case "specific-item": {
    //       const targetItem = PersonaDB.getItemById(condition.itemId);
    //       if (!targetItem || !targetItem.isCarryableType()) {return undefined;}
    //       return itemList.some(item=> item.isSameBaseItem(targetItem));
    //     }
        // case "has-tag":{
        //   const MCArray = multiCheckToArray(condition.tagId);
        //   return itemList.some( item =>
        //     item.tagList(null).some( tag=> 
        //       tag instanceof PersonaItem
        //       ? MCArray.includes(tag.system.linkedInternalTag) || MCArray.includes(tag.id)
        //       : MCArray.includes(tag))
        //   );
        // }
        // default:
        //   condition satisfies never;
        //   PersonaError.softFail(`Bad conmparison type for inventoyr item check:  ${(condition as GenericObject).itemCheck as string}`);
        //   return undefined;
      // }
    // }
    case "creature-type-is": {
      const target = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo)[0];
      if (!target) {return undefined;}
      return multiCheckContains(condition.creatureType, [target.system.creatureType]);
    }

    case "social-availability": {
      return resolveSocialAvailabilityCheck(condition, situation, ownershipInfo);
    }

    case "cameo-in-scene": {
      if (!checkSituationProp(situation, "cameo")) { return undefined; };
      return Boolean(situation.cameo);
    }

    // case "arcana-is": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   if (!target) {return undefined;}
    //   const tarot = target.system.tarot;
    //   if (!tarot) {return undefined;}
    //   return target.system.tarot == condition.tarot;
    // }

    case "logical-and":
    case "logical-or": {
      const comp1 = {
        ...ownershipInfo,
        ...condition.comparison1 as NonDeprecatedPrecondition<Precondition>,
        //this is guaranteed to be nondeprecated by convertPrecondition function working deep into logical ors
      };
      const comp2 = {
        ...ownershipInfo,
        ...condition.comparison2 as NonDeprecatedPrecondition<Precondition>,
        //this is guaranteed to be nondeprecated by convertPrecondition function working deep into logical ors
      };
      if (condition.boolComparisonTarget == "logical-or") {
        return testPrecondition(comp1, situation, ownershipInfo) || testPrecondition(comp2, situation, ownershipInfo);
      } else {
        return testPrecondition(comp1, situation, ownershipInfo) && testPrecondition(comp2, situation, ownershipInfo);
      }
    }
    case "scene-clock-name-is":
      return SceneClock.instance.clockName.toUpperCase().trim() == condition.clockName.toUpperCase().trim();
    // case "using-meta-pod": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   if (!target.isValidCombatant()) {return false;}
    //   return target.isUsingMetaPod();
    // }
    // case "actor-exists": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   return (target != undefined);
    // }
    // case "knows-power": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   const power = PersonaDB.allPowers().get(condition.powerId);
    //   if (!power) {return false;}
    //   return target.powers.includes(power);
    // }
    // case "has-class": {
    //   const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
    //   if (!target) {return undefined;}
    //   return multiCheckContains(condition.classId, [target.class.id]);
    // }
    case "status-to-be-inflicted": {
      if ("statusEffect" in situation && typeof situation.statusEffect == "string") {
        return multiCheckContains(condition.status, [situation.statusEffect]);
      }
      return false;
    }
    case "power-has":
      return powerHasConditional(condition, situation, ownershipInfo);
    case "roll-property-is":
      return rollPropertyIs(condition, situation);
    case "combat-comparison":
      return combatComparison(condition, situation, ownershipInfo);
    case "special-boolean":
      return specialComparison(condition, situation);
    case "actor-property":
      return ActorBooleanComparison(condition, situation, ownershipInfo);
    default :
      condition satisfies never;
      return undefined;
  }
}

function ActorBooleanComparison (condition: PreconditionType & BooleanComparisonPC & {boolComparisonTarget: "actor-property"}, situation: Situation,  ownershipInfo: EffectOwnershipData) : U<boolean> {
  switch (condition.actorProperty) {
    case "can-switch-persona": {
      if (!checkSituationProp(situation, "user")) { return undefined; };
      const user = PersonaDB.findActor(situation.user);
      return user.personas.canSwitchPersonas;
    }
    case "has-status" : {
      const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
      if (!arr) {return undefined;}
      return arr.some( target => {
        const targetActor = target instanceof PersonaActor ? target : target.actor;
        if (typeof condition.status == "string") {
          return (targetActor.statuses.has(condition.status));
        } else {
          return Object.entries(condition.status)
            .filter( ([_, val]) => val== true)
            .some( ([sname,_]) => targetActor.statuses.has(sname as StatusEffectId));
        }
      });
    }
    case "has-item-in-inventory": {
      const targets = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo);
      if (!targets) {return undefined;}
      const itemList = targets.flatMap( target => condition.equipped
        ? target.equippedItems()
        : target.items.contents);
      switch (condition.itemCheck) {
        case undefined:
        case "specific-item": {
          const targetItem = PersonaDB.getItemById(condition.itemId);
          if (!targetItem || !targetItem.isCarryableType()) {return undefined;}
          return itemList.some(item=> item.isSameBaseItem(targetItem));
        }
        case "has-tag":{
          const MCArray = multiCheckToArray(condition.tagId);
          return itemList.some( item =>
            item.tagList(null).some( tag =>
              tag instanceof PersonaItem
              ? MCArray.includes(tag.system.linkedInternalTag) || MCArray.includes(tag.id)
              : MCArray.includes(tag))
          );
        }
        default:
          condition satisfies never;
          PersonaError.softFail(`Bad conmparison type for inventoyr item check:  ${(condition as GenericObject).itemCheck as string}`);
          return undefined;
      }
    }
    case "target-owner-comparison": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      const target2 = getSubjectActors(condition, situation, "conditionTarget2", ownershipInfo)[0];
      if (!target || !target2) {return undefined;}
      return target == target2;
    }
    case "using-meta-pod": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target.isValidCombatant()) {return false;}
      return target.isUsingMetaPod();
    }
    case "actor-exists": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      return (target != undefined);
    }
    case "knows-power": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      const power = PersonaDB.allPowers().get(condition.powerId);
      if (!power) {return false;}
      return target.powers.includes(power);
    }
    case "has-class": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target) {return undefined;}
      return multiCheckContains(condition.classId, [target.class.id]);
    }
    case "shadow-role-is": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target) {return undefined;}
      if (!target.isShadow()) {return false;}
      if (typeof condition.shadowRole == "string") {
        return target.hasRole(condition.shadowRole);
      }
      return multiCheckContains(condition.shadowRole, target.shadowRoles);
    }
    case "is-same-arcana": {
      if (!checkSituationProp(situation, "attacker")) { return undefined; };
      const actor = PersonaDB.findActor<SocialLink | ValidAttackers>(situation.attacker);
      const targetActor = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo)[0];
      if (!targetActor) {return undefined;}
      return actor.system.tarot == targetActor.system.tarot;
    }
    case "is-shadow": {
      const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
      if (!arr) {return undefined;}
      return arr.some( target => {
        const targetActor = target instanceof PersonaActor ? target : target.actor;
        return targetActor.isShadow();
      });
    }
    case "is-pc": {
      const targets = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo);
      if (!targets) {return undefined;}
      return targets.some( target => target.isRealPC());
    }
    case "arcana-is": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target) {return undefined;}
      const tarot = target.system.tarot;
      if (!tarot) {return undefined;}
      return target.system.tarot == condition.tarot;
    }

    case "social-target-is": {
      const arr = getSubjects(condition, situation, "conditionTarget", ownershipInfo);
      if (!arr) {return undefined;}
      return arr.some( target => {
        const desiredActor = getSocialLinkTarget(condition.socialLinkIdOrTarot, situation, ownershipInfo.source);
        return target == desiredActor;
      });
    }
    case "social-target-is-multi": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target) { return undefined; }
      const actors= multiCheckToArray(condition.socialLinkIdOrTarot) as SocialLinkIdOrTarot[];
      return actors.some(actor => getSocialLinkTarget(actor, situation, ownershipInfo.source) == target);
    }

    default:
      condition satisfies never;
  }
}



function hasTagConditional(condition: PreconditionType & BooleanComparisonPC & {boolComparisonTarget: "has-tag"}, situation: Situation, ownershipInfo: EffectOwnershipData) : boolean | undefined {
  switch (condition.tagComparisonType) {
    case undefined:
    case "item-used-consumable":
    case "power": {
      if (!checkSituationProp(situation, "usedPower")) { return undefined; };
      const power = PersonaDB.findItem(situation.usedPower);
      if (!power) {return undefined;}
      let user: ValidAttackers | null;
      switch (true) {
        case checkSituationProp(situation, "attacker"):
          user = PersonaDB.findActor(situation.attacker);
          break;
        case checkSituationProp(situation, "user"):
          user = PersonaDB.findActor(situation.user);
          break;
        default:
          user = null;
          break;
      }
      const extraTags = "addedTags" in situation ? situation.addedTags ?? [] : [];
      const powerTags = power.tagList(user).concat(extraTags as PowerTag[] );//TODO: Fix Later. this is a hack to avoid a typeerror
      const tagList = unifiedTagList(powerTags);
      if (condition.powerTag == undefined) {
        //weird Sachi Error
        const source = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source) : undefined;
        if (source) {
          PersonaError.softFail(`Error in ${source?.name}, no Power Tags provided`, condition, situation, source);
        } else {
          PersonaError.softFail(`No power tags provided in unsourced Power`, condition, situation, source);
        }
        return undefined;
      }
      return multiCheckContains(condition.powerTag, tagList);
    }
    case "actor": {
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target) {return undefined;}
      return multiCheckTest(condition.creatureTag, x => target.hasCreatureTag(x));
    }
    case "roll": {
      if (!checkSituationProp(situation, "rollTags")) { return undefined; };
      const rollTags = unifiedTagList(situation.rollTags);
      return multiCheckContains(condition.rollTag, rollTags);
    }
    case "weapon":{
      const target = getSubjectActors(condition, situation, "conditionTarget", ownershipInfo)[0];
      if (!target || !target.weapon || target.isNPC()) {return undefined;}
      const tagCheck = condition.rollTag;
      const tagIds = unifiedTagList(target.weapon.tagList(target));
      return multiCheckContains(tagCheck, tagIds);
    }
    case "considered-item": {
      const item = "item" in situation ? PersonaDB.findItem(situation.item) : null;
      if (!item) {return undefined;}
      const tagCheck = condition.itemTag;
      const tagIds = unifiedTagList(item.tagList(null));
      return multiCheckContains(tagCheck, tagIds);
    }
    case "status-subtag": {
      if (condition.conditionTarget == "triggering-status") {
        if (!checkSituationProp(situation, "statusEffect")) {
          return undefined;
        }
        const status = TagManager.resolveTag( situation.statusEffect);
        if (!(status instanceof PersonaItem)) {
          return false;
        }
        const subtags = status.tagList(null)
          .filter (x=> x instanceof PersonaItem)
          .map( x=> x.id);
        return multiCheckContains(condition.statusSubTagId, subtags);
      }
      //do standard condition target check
      const cond = condition as typeof condition & {conditionTarget: ConditionTarget};
      const targets = getSubjectActors(cond, situation, "conditionTarget", ownershipInfo);
      const ids = multiCheckToArray(condition.statusSubTagId);
      return targets.some( x=> x.hasStatusWithSubTag(ids));
    }
    default:  {
      condition satisfies never;
      PersonaError.softFail(`Can't run hasTagConditional becuase tagComparionType is invalid (${(condition as Record<string,string>)["tagComparisonType"]})`);
      return undefined;
    }
  }
}

function booleanComparison(condition : PreconditionType & {type: "boolean"}, situation: Situation, ownershipInfo: EffectOwnershipData): boolean {
  const testState = getBoolTestState(condition, situation, ownershipInfo);
  if (testState === undefined) {return false;}
  const targetState = condition.booleanState ?? false;
  return targetState == testState;
}

function getUser (target: UserComparisonTarget, situation : Situation) : FoundryUser | undefined {
  switch (target) {
    case "triggering-user":
      if ("triggeringUser" in situation) {
        const userId = situation.triggeringUser ?? "";
        return game.users.get(userId);
      }
      break;
    case "current-user":
      return game.user;
    default:
      target satisfies never;
  }
  return undefined;
}

function getSubjectTokens<K extends string, T extends Record<K, ConditionTarget>>( cond: T, situation: Situation, field : K, ownershipInfo: EffectOwnershipData): PToken[] {
  const subjects = getSubjects(cond, situation, field, ownershipInfo)
    .filter( subject =>  subject instanceof TokenDocument);
  return subjects;
}

export function getSubjectActors<K extends string, T extends Record<K, ConditionTarget>>( cond: T, situation: Situation, field : K, ownershipInfo: EffectOwnershipData): (ValidAttackers | NPC) []{
  const subjects = getSubjects(cond, situation, field, ownershipInfo)
    .map( subject => subject instanceof TokenDocument ? subject.actor : subject);
  return subjects;
}

function getSubjectPersonas<K extends string, T extends Record<K, ConditionTarget>>( cond: T, situation: Situation, field : K, ownershipInfo: EffectOwnershipData) : Persona[] {
  return accessPersonaCache(situation, field, () => {
    return getSubjects(cond, situation, field, ownershipInfo)
      .map( subject => {
        if (subject instanceof TokenDocument) {
          subject = subject.actor;
        }
        if (subject.isValidCombatant()) {
          return subject.persona();
        }
      })
      .filter (x=> x!= undefined);
  });
}

function accessPersonaCache(_situation: Situation, _dataLoc: string, creatorFn: () => Persona[]) : Persona[] {
  //this had issues so we probably need to revise this for different situations
  return creatorFn();
}

export function getSocialLinkTarget(socialLinkIdOrTarot: SocialLinkIdOrTarot, situation: U<Situation>, source: N<Sourced<object>["source"]>): NPC | PC | undefined {
  if (socialLinkIdOrTarot == undefined ) {return undefined;}
  let targetIdOrTarot : SocialLinkIdOrTarot | undefined = socialLinkIdOrTarot;
  targetIdOrTarot = resolveSocialNonIDTarget(targetIdOrTarot, situation, source);
  if (targetIdOrTarot == "target") {
    PersonaError.softFail( "Target seen in targetIdOrtarot and shouldnt' be there");
    return undefined;
  }
  if (!targetIdOrTarot) {return undefined;}
  return resolveActorIdOrTarot(targetIdOrTarot);
}

function resolveSocialNonIDTarget (
  targetIdOrTarot :  SocialLinkIdOrTarot,
  situation: U<Situation>,
  source: N<Sourced<object>["source"]>)
  : U<Exclude<SocialLinkIdOrTarot, keyof typeof SOCIAL_LINK_OR_TAROT_OTHER>> {
    type ret = U<Exclude<SocialLinkIdOrTarot, keyof typeof SOCIAL_LINK_OR_TAROT_OTHER>>;
    type testFilter = keyof typeof SOCIAL_LINK_OR_TAROT_OTHER;
    const test: testFilter = targetIdOrTarot as testFilter;
    switch (test) {
      case "target":
      case "": {
        if (situation && checkSituationProp(situation, "target")) {
          return situation.target.actorId;
        }
        return undefined;
      }
      case "attacker": {
        if (!situation || !checkSituationProp(situation, "attacker")) { return undefined; }
        return  situation.attacker.actorId;
      }
      case "user": {
        if (!situation || !checkSituationProp(situation, "user")) { return undefined; }
        return situation.user.actorId;
      }
      case "cameo": {
        if (!situation || !checkSituationProp(situation, "cameo")) { return undefined; }
        return situation.cameo.actorId;
      }
      case "SLSource": {
        let x : U<typeof targetIdOrTarot>= targetIdOrTarot;
        const SLSource = source ? PersonaDB.find(source as UniversalItemAccessor<PersonaItem>) : undefined;
        x = SLSource?.parent instanceof PersonaActor ? SLSource.parent.id : undefined;
        if (x == PersonaDB.personalSocialLink().id) {
          PersonaError.softFail("Using Personal Link");
          return undefined;
        } else if (x == PersonaDB.teammateSocialLink().id) {
          PersonaError.softFail("Using Teammate link as source");
          return undefined;
        }
        return x;
      }
      default:
        test satisfies never;
    }
    const ret =  targetIdOrTarot as Exclude<typeof targetIdOrTarot , testFilter>;
    return ret;
  };


export function resolveActorIdOrTarot (targetIdOrTarot: PersonaActor["id"] | TarotCard)  {
  const idTest = PersonaDB.getActorById(targetIdOrTarot as PersonaActor["id"]);
  if (idTest != undefined) {
    if (idTest.isNPCAlly()) {
      return idTest.getNPCProxyActor();
    }
    if (idTest.isPC() || idTest.isNPC()) {
      return idTest;
    }
  }
  return PersonaDB.getSocialLinkByTarot(targetIdOrTarot);
}

function getSubjects<K extends string, T extends Record<K, ConditionTarget>>( cond: T, situation: Situation, field : K, ownershipInfo: EffectOwnershipData) : readonly (PToken | ValidAttackers | NPC) []{
  if (!(field in cond)) {
    // Debug(`${field} not present in condition`, cond, situation, field );
    return [];
  }
  const condTarget = cond[field];
  switch (condTarget) {
    case "owner": {
      //owner of the power in question
      if (ownershipInfo.owner) {
        try {
          const owner = PersonaDB.findActor(ownershipInfo.owner);
          if (game.combat) {
            const combatants = game.combat.getCombatantsByActor(owner);
            if (combatants.length > 0) {
              return combatants.map( c=> c.token as PToken);
            }
          }
          if (owner) { return [owner as ValidAttackers];}
        } catch (e) {
          //if owner can't be found
          if (e instanceof Error) {
            console.log(e, e.stack);
            Debug(e);
          }
        }
      }
      const source = ownershipInfo.source ? PersonaDB.find(ownershipInfo.source) : undefined;
      if (source && source.parent instanceof PersonaActor) {
        const parent = source.parent;
        if (parent instanceof PersonaActor && parent.isValidCombatant()) {return [parent];}
      }
      if ("actorOwner" in cond && cond.actorOwner) {
        const tok = 	PersonaCombat.getPTokenFromActorAccessor(ownershipInfo.owner as NonNullable<EffectOwnershipData["owner"]>);
        return tok ? [tok] : [];
      }
      return [];
    }
    case "attacker":
      if (!checkSituationProp(situation, "attacker")) { return []; }
      if (situation.attacker?.token){
        const tok =  PersonaDB.findToken(situation.attacker.token) as PToken ;
        return tok ? [tok] : [];
      } else {
        const tok = situation.attacker ? PersonaDB.findActor<SocialLink | ValidAttackers>(situation.attacker): undefined;
        return tok ? [tok] : [];
      }
    case "target": {
      if (!checkSituationProp(situation, "target")) { return []; }
      if (situation.target?.token) {
        const tok = PersonaDB.findToken(situation.target.token) as PToken | undefined;
        return tok ? [tok] : [];
      }
      const actor = situation.target ? PersonaDB.findActor<SocialLink | ValidAttackers>(situation.target): undefined;
      return actor ? [actor] : [];
    }
    case "user":
      if (!checkSituationProp(situation, "user")) { return []; }
      if (!situation.user) {return [];}
      if (situation?.user?.token) {
        const tok =  PersonaDB.findToken(situation.user.token) as PToken | undefined;
        return tok ? [tok] : [];
      } else {
        const tok=  PersonaDB.findActor(situation.user);
        return tok ? [tok] : [];
      }
    case "triggering-character":
      if ( !("triggeringCharacter" in situation)|| !situation.triggeringCharacter) {return [];}
      if (situation.triggeringCharacter.token) {
        const tok= PersonaDB.findToken(situation.triggeringCharacter.token) as PToken | undefined;
        return tok ? [tok] : [];
      } else {
        const actor =  PersonaDB.findActor(situation.triggeringCharacter);
        return actor ? [actor] : [];
      }
    case "cameo":
      if (!checkSituationProp(situation, "cameo")) { return []; }
      if (!situation.cameo) {return [];}
      if (situation.cameo.token) {
        const tok =  PersonaDB.findToken(situation.cameo.token) as PToken | undefined;
        return tok ? [tok] : [];
      } else {
        const actor = PersonaDB.findActor(situation.cameo);
        return actor ? [actor] : [];
      }
    case "all-foes":
    case "all-allies": {
      if (!checkSituationProp(situation, "user")) {
        return [];
      }
      const user = PersonaDB.findActor(situation.user);
      const combat= PersonaCombat.combat;
      if (!combat) {return [];}
      const combatant = combat.getCombatantsByActor(user).at(0);
      if (!combatant) {return [];}
      if (condTarget == "all-foes") {
        return combat.getFoes(combatant).map (c => c.actor);
      }
      if (condTarget == "all-allies") {
        return combat.getAllies(combatant).map( c=> c.actor);
      }
      condTarget satisfies never;
      PersonaError.softFail(`Ilegal result for condTarget ${condTarget as string}`);
      // PersonaError.softFail("all-foes and all-allies not allowed as part of a conditional");
      return [];
    }
    case "all-in-region": {
      let id : string | undefined;
      if ("triggeringRegionId" in situation) {
        id = situation.triggeringRegionId;
      }
      const region = Metaverse.getRegion(id);
      if (!region) {return [];}
      //have to get all in scene due to party token mucking it up
      // const tokens = Array.from(region.tokens)
      const tokens = region.parent.tokens.contents
      .filter( tok => tok.actor && tok.actor.isValidCombatant());
      return tokens as PToken[];
    }
    case "navigator": {
      const nav = PersonaDB.getNavigator();
      return nav ? [nav] : [];
    }
    case "pc-party": {
      return PersonaDB.activePCParty();
    }
    default: {
      condTarget satisfies undefined;

      if (checkSituationProp(situation, "target") && situation.target?.token) {
        const tok = PersonaDB.findToken(situation.target.token) as PToken | undefined;
        return tok ? [tok] : [];
      }
      if (!checkSituationProp(situation, "user")) { return []; }
      const actor=  PersonaDB.findActor(situation.user);
      return actor ? [actor] : [];
    }
  }
}

export function multiCheckToArray<
  const T extends string,
  > (multiCheck: MultiCheckOrSingle<T>) : T[] {
    if (multiCheck == undefined) {return [];}
    if (typeof multiCheck == "string") {return [multiCheck];}
    const cache= MultiCheckArrayCache.get(multiCheck);
    if (cache != undefined) {return cache as T[];}
    const val = Object.entries(multiCheck)
      .filter( ([_, val]) => val == true)
      .map( ([k,_v]) => k as T);
    MultiCheckArrayCache.set(multiCheck, val);
    return val;
  }

export function multiCheckToSet<
  const T extends string,
  > (multiCheck: MultiCheckOrSingle<T>) : Set<T> {
    if (multiCheck == undefined) {return new Set();}
    if (typeof multiCheck == "string") {
      return new Set([multiCheck]);
    }
    const cache= MultiCheckSetCache.get(multiCheck);
    if (cache != undefined) {return cache as Set<T>;}
    const trueKeys = Object
    .entries(multiCheck)
    .filter( ([_, val]) => val == true)
    .map( ([k, _v]) => k);
    const set= new Set(trueKeys);
    MultiCheckSetCache.set(multiCheck, set);
    return set as Set<T>;
  }

export function multiCheckContains<T extends R, const R extends string>(multiCheck: MultiCheck<T> | T, arrOrSingle: readonly R[] | R) : boolean {
  const arr : readonly T[] = Array.isArray(arrOrSingle)
    ? arrOrSingle
    : [arrOrSingle];
  if (typeof multiCheck != "object") {
    return arr.includes(multiCheck);
  }
  const set = multiCheckToSet(multiCheck);
  return arr.some (x=> set.has(x));
}

function multiCheckTest<T extends string>(multiCheck: MultiCheck<T> | T, testFn: (x: T) => boolean) : boolean {
  if (typeof multiCheck != "object") {
    return testFn(multiCheck);
  }
  const arr = multiCheckToArray(multiCheck);
  return arr.some(x=> testFn(x));
}

export function numberOfOthersWithResolver(condition: NumberOfOthersWithComparison, situation : Situation, ownershipInfo: EffectOwnershipData) : number | false {
  let targets : PersonaActor[] = [];
  getSubjectActors(condition, situation, "conditionTarget", ownershipInfo).some ( subject => {
    if (!subject) {return false;}
    const combat = game.combat as PersonaCombat | undefined;
    switch (condition.group) {
      case "allies": {
        if (subject.isNPC()) {return false;}
        if (combat) {
          const comb = combat.getCombatantsByActor(subject).at(0);
          if (!comb) {return false;}
          const allies = combat.getAllies(comb);
          targets.push(...allies
            .map( x=> x.actor)
            .filter (x=> x != undefined)
          );
        } else {
          if (subject.getAllegiance() != "PCs") {
            return false;
          }
          const token= (game.scenes.current as PersonaScene).findActorToken(subject);
          if (!token) {return false;}
          const allies = PersonaCombat.getAllAlliesOf(token as PToken);
          targets= allies.map( x=> x.actor)
            .filter (x=> x != undefined);
        }
        break;
      }
      case "enemies": {
        if (!combat) {return false;}
        const token= (game.scenes.current as PersonaScene).findActorToken(subject);
        if (!token) {return false;}
        const foes = PersonaCombat.getAllEnemiesOf(token as PToken);
        targets.push( ...foes.map( x=> x.actor)
          .filter (x=> x != undefined)
        );
        break;
      }
      case "both": {
        if (!combat) {
          const token = (game.scenes.current as PersonaScene).findActorToken(subject);
          const allies = PersonaCombat.getAllAlliesOf(token as PToken);
          targets.push(...allies.map( x=> x.actor)
            .filter (x=> x != undefined)
          );
        } else {
          targets.push(...combat.combatants.contents
            .map( x=> x.actor)
            .filter (x=> x != undefined)
          );
        }
        break;
      }
      default:
        condition.group satisfies never;
        return false;
    }
  });
  if (targets.length == 0) {return false;}
  return targets.reduce(
    function (a,act) {
      const acc = (act as ValidAttackers).accessor;
      const situation : Situation = {
        user: acc,
        target: acc,
      };
      const sourcedP = {
        ...PreconditionConverter.convertDeprecated(condition.otherComparison),
      };
      return	a + (testPrecondition(sourcedP, situation, ownershipInfo) ? 1 : 0);
    }
    , 0);
}

function powerHasConditional(condition : PreconditionType  & {type: "boolean"; boolComparisonTarget: "power-has"}, situation: Situation, ownershipInfo: EffectOwnershipData) : U<boolean> {
  if (!checkSituationProp(situation, "usedPower")) { return undefined; }
  const power = PersonaDB.findItem(situation.usedPower);
  switch (condition.powerProp) {
    case "power-target-type-is": {
      if (!power) {
        PersonaError.softFail(`Can't find power in conditional`);
        return undefined;
      }
      return multiCheckContains(condition.powerTargetType, [power.targets()]);
    }
    case "has-tag": {
      const conditionMod = {
        ...condition,
        tagComparisonType: "power",
        boolComparisonTarget: "has-tag",
      } as const;
      return hasTagConditional(conditionMod, situation, ownershipInfo);
    }
    case "damage-type-is": {
      if (!power || power.isCardItem()) {return undefined;}
      const attackerAcc = checkSituationProp(situation, "attacker")
      ? situation.attacker
      : checkSituationProp(situation, "user")
      ? situation.user
      : undefined;
      if (!attackerAcc) {return undefined;}
      const attacker = PersonaDB.findActor(attackerAcc);
      if (!attacker) {return undefined;}
      const powerDType = power.getDamageType(attacker);
      return damageTypeComparison(condition, condition.powerDamageType, powerDType, ownershipInfo);
    }
    case "power-type-is": {
      if (!power.isPower()) {return false;}
      const set =  multiCheckToSet(condition.powerType);
      return set.has(power.system.subtype);
    }
    case "power-slot-is": {
      if (power.system.type == "consumable") {return undefined;}
      if (power.system.type == "skillCard") {return undefined;}
      const slot = condition.slotType;
      return slot[String(power.system.slot)];
    }
    case "power-name-is": {
      return power.id == condition.powerId;
    }
    case "is-consumable": {
      return power.isConsumable();
    }
    case "power-targets-defense":
      if (power.isCardItem()) {
        return condition.defense == "none";
      }
      return multiCheckContains(condition.defense, power.system.defense);
    default:
      condition satisfies never;
      return undefined;
  }
}

function rollPropertyIs(condition : PreconditionType  & {type: "boolean"; boolComparisonTarget: "roll-property-is"}, situation: Situation) : U<boolean> {
  switch (condition.rollProp) {
    case "is-critical":
      return CombatEngine.isCrit(situation);
    case "is-hit":
      return CombatEngine.isAnyHit(situation);
    case "is-within-ailment-range":
      return CombatEngine.isAnyHit(situation) && "withinAilmentRange" in situation ? situation.withinAilmentRange ?? false : false;
    case "is-within-instant-death-range":
        return CombatEngine.isAnyHit(situation) && "withinInstantKillRange" in situation
        ? (situation.withinInstantKillRange ?? false)
        : false;
    case "is-fumble":
        return CombatEngine.isFumble(situation);
    case "is-evade":
        return CombatEngine.isEvade(situation);
    case "is-any-full-miss":
        return CombatEngine.isAnyFullMiss(situation);
    case "is-basic-miss":
      return CombatEngine.isBasicMiss(situation);
    default:
      condition.rollProp satisfies never;
      return undefined;
  }
}

function simpleCombatComparison(condition : PreconditionType  & {type: "boolean"; boolComparisonTarget: "combat-comparison", conditionTarget?: undefined}, situation: Situation) : U<boolean> {
  switch (condition.combatProp) {
    case "in-combat":
      return Metaverse.getPhase() == "combat";
    case "combat-result-is":
      if ("combatOutcome" in situation) {
        return situation.combatOutcome == condition.combatOutcome;
      }
      return false;
    case "struck-weakness": {
      if (!("usedPower" in situation) || !situation.usedPower) { return undefined; }
      if (!checkSituationProp( situation, "target")) {
        return undefined;
      }
      const target = PersonaDB.findActor(situation.target);
      const power = PersonaDB.findItem(situation.usedPower);
      if (power.isCardItem()) {return undefined;}
      if (!checkSituationProp(situation, "attacker")) {return undefined;}
      const attacker = PersonaDB.findActor(situation.attacker);
      if (!attacker.isValidCombatant()) {return undefined;}
      const resist = target.persona().elemResist(power.getDamageType(attacker));
      if (resist == "weakness") {return true;}
      return false;
    }
  }

}

function combatComparison(condition : PreconditionType  & {type: "boolean"; boolComparisonTarget: "combat-comparison"}, situation: Situation, ownershipInfo: EffectOwnershipData)  : U<boolean> {
  switch (condition.combatProp) {
    case "in-combat":
    case "combat-result-is":
    case "struck-weakness":
      return simpleCombatComparison(condition, situation);
  }
  const subjects = getSubjectPersonas(condition, situation, "conditionTarget", ownershipInfo);
  if (!subjects || !subjects.at(0)) {return undefined;}
  const combat = PersonaCombat.combat;
  switch (condition.combatProp) {
    case "engaged": {
      if (!combat) {return undefined;}
      return subjects.some( subject => {
        const subjectToken = subject instanceof TokenDocument ? PersonaDB.getUniversalTokenAccessor(subject) : combat.getToken((subject.user).accessor);
        if (!subjectToken) {
          return false;
        }
        return combat.isEngagedByAnyFoe(subjectToken);
      });
    }
    case "is-dead": {
      return subjects
      .some( target => target.hp <= 0);
    }
    case "is-distracted":
      if (subjects.length == 0) {return undefined;}
      return subjects.some( x=> x.user.isDistracted());
    case "engaged-with" : {
      if (!combat) {return undefined;}
      const target = getSubjectTokens(condition, situation, "conditionTarget", ownershipInfo)[0];
      const target2 = getSubjectTokens(condition, situation, "conditionTarget2", ownershipInfo)[0];
      if (!target || !target2) {return undefined;}
      const tok1 = PersonaDB.getUniversalTokenAccessor(target);
      const tok2 = PersonaDB.getUniversalTokenAccessor(target2);
      return combat.isEngaging(tok1, tok2);
    }
    case "in-melee-with": {
      if (!combat) {return undefined;}
      const target = getSubjectTokens(condition, situation, "conditionTarget", ownershipInfo)[0];
      const target2 = getSubjectTokens(condition, situation, "conditionTarget2", ownershipInfo)[0];
      if (!target || !target2) {return undefined;}
      const tok1 = PersonaDB.getUniversalTokenAccessor(target);
      const tok2 = PersonaDB.getUniversalTokenAccessor(target2);
      return combat.isInMeleeWith(tok1, tok2);
    }
    case "is-vulnerable-to":
    case "is-resistant-to": {
      return subjects.some( target => {
        const arr = typeof condition.powerDamageType == "string" ? [condition.powerDamageType] : multiCheckToArray(condition.powerDamageType);
        return arr.some( dtype => {
          if (dtype == "by-power") {
            if (!checkSituationProp(situation, "usedPower")) { return undefined; }
            if (!checkSituationProp(situation, "attacker")) { return undefined; }
            const power = PersonaDB.findItem(situation.usedPower);
            if (power.isCardItem()) {return undefined;}
            const attacker = PersonaDB.findActor(situation?.attacker);
            dtype = power.getDamageType(attacker);
          }
          const resist = target.elemResist(dtype);
          switch (resist) {
            case "resist": case "block": case "absorb": case "reflect":
              return condition.combatProp == "is-resistant-to";
            case "weakness":
              return condition.combatProp == "is-vulnerable-to";
            case "normal": return false;
            default:
              resist satisfies never;
              return false;
          }
        });
      });
    }
    case "is-enemy":{
      const target = getSubjectTokens(condition, situation,   "conditionTarget", ownershipInfo)[0];
      const target2 = getSubjectTokens(condition, situation, "conditionTarget2", ownershipInfo)[0];
      if (!target || !target2) {return undefined;}
      const combat = PersonaCombat.combat;
      if (!combat) {return undefined;}
      const enemies = combat.getAllEnemiesOf(target);
      return enemies.includes(target2);
    }
    default:
      condition satisfies never;
  }

}

export function unifiedTagList<T extends string>(tagList?: readonly (Tag | T)[]) : string[]{
  if (tagList == undefined) {return [];}
  return tagList
    .filter (tag=> typeof tag == "string" || tag instanceof PersonaItem)
    .flatMap (tag => typeof tag == "string"? [tag] : [tag.id, tag.system.linkedInternalTag]);
}

function resolveSocialAvailabilityCheck(condition: PreconditionType & {type: "boolean", boolComparisonTarget: "social-availability" }, situation: Situation, ownershipInfo: EffectOwnershipData) :U<boolean>{
  if (!condition.conditionTarget) {
    console.warn("defaulting to condition Target 'user' in condition");
    Debug(condition, ownershipInfo);
    //@ts-expect-error modifying readonly
    condition.conditionTarget = "user";
  }
  let target1 = getSubjectActors(condition, situation,  "conditionTarget", ownershipInfo)[0];
  if (!target1) {
    if (!checkSituationProp(situation, "user")) { return undefined; }
    target1 = PersonaDB.findActor(situation.user);
    if (!target1) {return undefined;}
  }
  if (target1.isShadow()) {return undefined;}
  switch (condition.socialTypeCheck) {
    case "relationship-type-check": {
      const target2 = getSocialLinkTarget(condition.socialLinkIdOrTarot ?? "", situation, ownershipInfo.source);
      const link = target1.socialLinks.find(x=>x.actor == target2);
      if (!link) {return undefined;}
      return link.relationshipType.toUpperCase() == condition.relationshipType.toUpperCase();
    }
    case "is-social-disabled":
      return PersonaSocial.isDisabled(target1);
    case "is-available": {
      if (!target1.isPC()) {
        return undefined;
      }
      const target2 = getSocialLinkTarget(condition.socialLinkIdOrTarot ?? "", situation, ownershipInfo.source);
      if (!target2) {return undefined;}
      return PersonaSocial.isAvailable(target2, target1 );
    }
    case "is-dating": {
      const target2 = getSocialLinkTarget(condition.socialLinkIdOrTarot ?? "", situation, ownershipInfo.source);
      if (!target2) {return undefined;}
      return target1.social.isDating(target2);
    }
    default:
      condition satisfies never;
      PersonaError.softFail(`Unexpected social check ${(condition as Record<string,string>)?.socialTypeCheck}`);
      Debug(condition);
      Debug(situation);
      return undefined;
  }
}

function specialComparison(condition: PreconditionType & {type: "boolean", boolComparisonTarget: "special-boolean" }, situation: Situation): U<boolean> {
  switch (condition.specialType) {
    case "farming-can-harvest": {
      if (!checkSituationProp(situation, "user")) {return undefined;}
      const user = PersonaDB.findActor(situation.user);
      if (!user.isPC()) {return undefined;}
      return user.farming?.canHarvestCrops();
    }
    case "farming-can-plant": {
      if (!checkSituationProp(situation, "user")) {return undefined;}
      const user = PersonaDB.findActor(situation.user);
      if (!user.isPC()) {return undefined;}
      return user.farming?.canPlantCrops();
    }
    case "room-has-secret": {
      const region = Metaverse.getRegion();
      if (!region) {return undefined;}
      return region.hasSecret();
    }
    case "room-has-hazard": {
      const region = Metaverse.getRegion();
      if (!region) {return undefined;}
      return region.hasHazard();
    }
    case "room-has-modifier":{
      const region = Metaverse.getRegion();
      if (!region) {return undefined;}
      return region.allRoomEffects
      .some (eff=> eff.id == condition.roomModifierId);
    }
    case "social-abilities-allowed": {
      if (!checkSituationProp(situation, "user")) {return undefined;}
      const user = PersonaDB.findActor(situation.user);
      return !Metaverse.socialPowersBlocked(user);
    }
    default:
      condition satisfies never;
      return undefined;
  }
}

function damageTypeComparison (_condition: PreconditionType, multiCheck : MultiCheckOrSingle<DamageTypesPlusAffinity>, powerDType : Exclude<DamageType, "by-weapon">, ownershipInfo: EffectOwnershipData)  : U<boolean>{
  if (multiCheckContains<DamageTypesPlusAffinity, DamageTypesPlusAffinity>(multiCheck, "source-dtype"))  {
    const effectAffDType = getSourceDType(ownershipInfo, "source");
    if (effectAffDType != null
      && effectAffDType == powerDType) {return true;}
  }
  if (multiCheckContains<DamageTypesPlusAffinity, DamageTypesPlusAffinity>(multiCheck, "realSource-dtype"))  {
    const effectAffDType = getSourceDType(ownershipInfo, "realSource");
    if (effectAffDType != null
      && effectAffDType == powerDType) {return true;}
  }
  return multiCheckContains(multiCheck, [powerDType as string]);
}

export function getSourceDType(condition: Sourced<object>, prop : "source" | "realSource") : N<DamageType> {
  try {
    if (condition[prop] == null) {return null;}
    const source = PersonaDB.find(condition[prop]);
    if (source instanceof PersonaItem) {
      if ("dmg_type" in source.system) {
        return source.system.dmg_type && source.system.dmg_type != "none" ? source.system.dmg_type : null;
      }
      PersonaError.softFail(`No DamageType in ${source.type} from Precondition`);
      Debug(condition);
      return null;
    } else {
      PersonaError.softFail(`NonItemType in ${prop} Precondition`);
      Debug(condition);
      return null;
    }
  } catch {
    PersonaError.softFail(`Can't find ${prop} on Precondition`);
    Debug(condition);
  }
  return null;
}

const MultiCheckArrayCache : WeakMap<MultiCheck<string>, string[]>   = new WeakMap();
const MultiCheckSetCache : WeakMap<MultiCheck<string>, Set<string>>   = new WeakMap();


type PreconditionType = ConditionalEffectC["conditions"][number]["cond"];

type PreconditionContainerClass = ConditionalEffectC["conditions"][number];
