import {Consequence, CONSEQUENCE_AMOUNT_ACTOR_PROPERTIES, ConsequenceAmount, ConsequenceAmountV2, LEVEL_GAIN_TARGETS, NonDeprecatedConsequence, SITUATION_PROPERTIES} from "../../config/consequence-types.js"; import {CREATURE_TAGS} from "../../config/creature-tags.js";
import {DAMAGE_TYPES_PLUS_AFFINITY, RESIST_STRENGTHS} from "../../config/damage-types.js";
import {DAYS} from "../../config/days.js";
import {DEFENSE_TYPES} from "../../config/defense-types.js";
import {DAMAGE_SUBTYPES, POWERTYPES, TARGETING} from "../../config/effect-types.js";
import {EQUIPMENT_TAGS, WEAPON_TAGS} from "../../config/equipment-tags.js";
import {ITEM_PROPERTIES, MODIFIERS_TABLE, SPECIAL_PROPERTIES} from "../../config/item-modifiers.js";
import {CombatResultComparison} from "../../config/numeric-comparison.js";
import {POWER_TAGS} from "../../config/power-tags.js";
import {CONDITION_TARGETS, MultiCheck, NonDeprecatedPrecondition, STATUS_SUBTAG_CONDITION_TARGETS} from "../../config/precondition-types.js";
import {ROLL_TAGS_AND_CARD_TAGS} from "../../config/roll-tags.js";
import {CREATURE_TYPE, SHADOW_ROLE} from "../../config/shadow-types.js";
import {SLOTTYPES} from "../../config/slot-types.js";
import {STATUS_EFFECT_DURATION_TYPES, STATUS_EFFECT_TRANSLATION_TABLE} from "../../config/status-effects.js";
import {STUDENT_SKILLS} from "../../config/student-skills.js";
import {TAROT_DECK} from "../../config/tarot.js";
import {TRIGGERS} from "../../config/triggers.js";
import {WEATHER_TYPES} from "../../config/weather-types.js";
import {PersonaActor} from "../actor/persona-actor.js";
import {MODIFIER_V2_TARGET} from "../bonus-calc.js";
import {PersonaItem} from "../item/persona-item.js";
import {PersonaDB} from "../persona-db.js";
import {PersonaError} from "../persona-error.js";
import {PersonaTagManager} from "../persona-tags.js";
import {localize} from "../persona.js";
import {PersonaSocial} from "../social/persona-social.js";
import {ConditionalEffectC} from "./conditional-effect-class.js";
import {ConditionalEffectManager} from "./conditional-effect-manager.js";
import {ConsequenceC} from "./consequence-class.js";
import {PreconditionC} from "./precondition-class.js";
import {getSocialLinkTarget, multiCheckToArray} from "./preconditions.js";

export class ConditionalEffectPrinter {
  static printEffects(effects: ConditionalEffectC[]) : string[] {
    return effects.map( x=> this.printEffect(x));
  }

  static printEffect(effect: ConditionalEffectC): string {
    return `${this.printConditions(effect.conditions)} ---- ${this.printConsequences(effect.consequences)}`;
  }

  static printConditions(cond: ConditionalEffectC["conditions"] | (readonly Precondition[])) : string {
    if (Array.isArray(cond)) {
      cond = ConditionalEffectC.createPreconditionOnly(cond).conditions;
    }
    const conditions = cond.map( c=> (c as PreconditionC).cond );
    return conditions
      .map( c=> this.printConditional(c))
      .join (", ");
  }

  static printConditional(cond: NonDeprecatedPrecondition<Precondition> | PreconditionC) : string {
    if (cond instanceof PreconditionC) {
      cond = cond.cond;
    }
    switch (cond.type) {
      case "boolean":
        return this.#printBooleanCond(cond);
      case "numeric":
        return this.printNumericCond(cond);
      case "always":
        return "always";
      case "miss-all-targets":
        return "Miss All Targets";
      case "save-versus": { const saveType = this.translate(cond.status!, STATUS_EFFECT_TRANSLATION_TABLE);
        return `on save versus ${saveType}`;
      }
      case "on-trigger": {
        const trig = this.translate(cond.trigger, TRIGGERS);
        return `trigger: ${trig}`;
      }
      case "never":
        return "Never";
      case "disable-on-debug":
        return "Disabled on Debug Mode";
      case "is-hit":
        return `Roll is ${cond.booleanState ? "" : "not"} a success`;
      case "diagnostic":
        return "Diagnostic breakpoint";
      default:
        cond satisfies never;
        PersonaError.softFail(`Unknown type ${(cond as {type?: string})?.type}`);
          return "ERROR (unknown type)";
        }
    }

    static translate<const T extends string>(items: MultiCheck<T> | T, translationTable?: Record<T, LocalizationString | string>) : string {
      try {
        if (typeof items == "string")  {
          return this._translate_sub(items, translationTable);
        }
        return Object.entries(items)
          .flatMap( ([k,v]) => v ? [k] : [])
          .map( (x:T)=> this._translate_sub(x, translationTable))
          .join(", ");
      } catch (e) {
        PersonaError.softFail(e as Error);
        return "ERROR (TRANSLATE)";
      }
    }

    private static _translate_sub<const T extends string>(item: T, translationTable?: Record<T, LocalizationString | string>) : string {
      const tagCheck = PersonaTagManager.resolveTag(item);
      if (tagCheck instanceof PersonaItem) {return tagCheck.displayedName;}
      return translationTable ? localize(translationTable[item] as LocalizationString) : item;
    }

    static #printBooleanCond (cond: NonDeprecatedPrecondition & {type: "boolean"}) :string {
      const target1 = ("conditionTarget" in cond) ? this.translate(cond.conditionTarget, STATUS_SUBTAG_CONDITION_TARGETS) : "";
      // const target2 = ("conditionTarget2" in cond) ? this.translate(cond.conditionTarget2, CONDITION_TARGETS): "" ;
      const not = !cond.booleanState ? "not" : "";
      switch (cond.boolComparisonTarget) {
        // case "engaged":
        //   return `${target1} is ${not} engaged with anyone`;
        // case "engaged-with":
        //   return `${target1} is ${not} engaged with ${target2}`;
        // case "metaverse-enhanced":
        //   return `metaverse is ${not} enhanced`;
        // case "is-shadow":
        //   return `${target1} is ${not} enemy type`;
        // case "is-pc":
        //   return `${target1} is ${not} PC type`;
        case "has-tag": {
          return this.#printHasTagCond(cond);
        }
        // case "in-combat":
        //   return `is ${not} in combat`;
        // case "is-critical":
        //   return `${not} critical hit/success`;
        // case "is-hit":
        //   return `${not} hit/success`;
        // case "is-dead":
        //   return `${target1} is ${not} dead`;
        // case "target-owner-comparison":
        //   return `${target1} is ${not} equal to ${target2}`;
        // case "damage-type-is": {
        //   const damageType = this.translate(cond.powerDamageType, DAMAGE_TYPES_PLUS_AFFINITY);
        //   return `Power Damage Type is ${not} ${damageType}`;
        // }
        // case "power-type-is": {
        //   const powerType = this.translate(cond.powerType, POWERTYPES);
        //   return `Power Type is ${not} ${powerType}`;
        // }
        // case "has-status": {
        //   const status = this.translate(cond.status, STATUS_EFFECT_TRANSLATION_TABLE);
        //   return `${target1} ${not} has status: ${status}`;
        // }
        // case "struck-weakness":
        //   return `attack ${not} targets a weakness`;
        // case "is-resistant-to": {
        //   const damageType = this.translate(cond.powerDamageType, DAMAGE_TYPES_PLUS_AFFINITY);
        //   return `${target1} is ${not} resistant to ${damageType}`;
        // }
      // case "is-same-arcana":
      //     return `${target1} is ${not} the same arcana as attacker`;
        case "flag-state":
          return `${target1} flag ${cond.flagId} is ${not} true`;
        // case "is-consumable":
        //   return `used power/item is ${not} a consumable item`;
        // case "power-target-type-is": {
        //   const targetType = this.translate(cond.powerTargetType, TARGETING);
        //   return `used power targets type is ${not}: ${targetType}`;
        // }
        case "weather-is": {
          const weather = this.translate(cond.weatherComparison, WEATHER_TYPES);
          return `weather is ${not}: ${weather}`;
        }
        case "weekday-is": {
          const weekday = this.translate(cond.days, DAYS);
          return `weekday is ${not} : ${weekday}`;
        }
        // case "social-target-is": { const link = cond.socialLinkIdOrTarot ? (game.actors.get(cond.socialLinkIdOrTarot as PersonaActor["id"]) as PersonaActor)?.displayedName : "ERROR (social-target-is)";
        //   return `social Target is ${not} ${link}`;
        // }
        // case "social-target-is-multi": {
        //   const actors = multiCheckToArray(cond.socialLinkIdOrTarot)
        //   .map( x=> x ? (game.actors.get(x as PersonaActor["id"]) as PersonaActor)?.displayedName ?? x : "ERROR (social-target-is-multi)");
        //   return `social Target is ${not} ${actors.join(", ")}`;
        // }
        // case "shadow-role-is": {
        //   const shadowRole = this.translate(cond.shadowRole, SHADOW_ROLE);
        //   return `${target1} role is is ${not} ${shadowRole}`;
        // }
        // case "is-distracted":
        //   return `${target1} is ${not} distracted`;
        case "active-scene-is":
          return `Active Scene is ${not} ${cond.sceneId}`;
        case "is-gm":
          return `User is ${not} GM`;
        // case "has-item-in-inventory": {
        //   switch (cond.itemCheck) {
        //     case undefined:
        //     case "specific-item": {
        //       const item = PersonaDB.getItemById(cond.itemId);
        //       return `${target1} ${not} has ${item?.name ?? "Unknown Item"} in Inventory`;
        //     }
        //     case "has-tag": {
        //       const tagList= this.translate(cond.tagId, {
        //         ...POWER_TAGS,
        //         ...EQUIPMENT_TAGS
        //       });
        //       return `${target1} ${not} has item with tags: ${tagList}`;
        //     }
        //     default:
        //       cond satisfies never;
        //       return "ERROR (has-tag)";
        //   }
        // }
        case "creature-type-is": {
          const creatureType = this.translate(cond.creatureType, CREATURE_TYPE);
          return `${target1} is ${not} of creature type: ${creatureType}`;
        }
        // case "power-slot-is": {
        //   const slot = this.translate(cond.slotType, SLOTTYPES);
        //   return `Power is ${not} of slot type: ${slot}`;
        // }
        case "social-availability":
          switch (cond.socialTypeCheck) {
            case "relationship-type-check":
              return `Relationship Type with ${target1} is ${not} ${cond.relationshipType}`;
            case "is-social-disabled":
              return `${target1} is ${not} socially Disabled`;
            case "is-available":
              return `${target1} is ${not} socially available`;
            case "is-dating":
              return `initiator is ${not} dating ${target1}`;
            default:
              cond satisfies never;
              return `ERROR (relationship-type-check)`;
          }
        // case "has-creature-tag": {
        //   const tags = this.translate(cond.creatureTag, CREATURE_TAGS);
        //   return `${target1} ${not} has Tag: ${tags}`;
        // }
        case "cameo-in-scene": {
          return `Scene ${not} has a cameo `;
        }
        // case "arcana-is": {
        //   const arcana = this.translate(cond.tarot, TAROT_DECK);
        //   return `Arcana is ${not} ${arcana}`;
        // }
        // case "is-enemy":
        //   return `${target1} is ${not} enemy of ${target2}`;
        case "logical-and": {
          const c1= this.printConditional(cond.comparison1 as NonDeprecatedPrecondition<Precondition>);
          const c2= this.printConditional(cond.comparison2 as NonDeprecatedPrecondition<Precondition>);
          return `(${c1} AND ${c2})`;
        }
        case "logical-or": {
          const c1= this.printConditional(cond.comparison1 as NonDeprecatedPrecondition<Precondition>);
          const c2= this.printConditional(cond.comparison2 as NonDeprecatedPrecondition<Precondition>);
          return `(${c1} OR ${c2})`;
        }
        case "scene-clock-name-is":
          return `Scene Clock is named ${cond.clockName}`;
        // case "is-within-ailment-range":
        //   return `Attack Roll hits and is within ailment range`;
        // case "is-within-instant-death-range":
        //   return `Attack roll hits and is within instant death range`;
        // case "using-meta-pod":
        //   return `${target1} is using Meta Pod`;
        // case "actor-exists":
        //   return `${target1} is present in scene`;
        // case "knows-power": {
        //   const pwr = PersonaDB.allPowers().get(cond.powerId);
        //   return `${target1} knows Power ${pwr?.displayedName ?? "UNKNOWN POWER"}`;
        // }
        // case "has-class": {
        //   const classes = multiCheckToArray(cond.classId);
        //   const CharClasses = classes
        //   .map( id => PersonaDB.getClassById(id)?.name ?? "Unknown class")
        //   .join(" ,");
        //   return `${target1} has Class: ${CharClasses}`;
        // }
        case "status-to-be-inflicted":
          return `Status ${this.translate(cond.status, STATUS_EFFECT_TRANSLATION_TABLE)} is about to be inflicted`;
        case "power-has":
          return this.printPowerHasConditional(cond);
        case "roll-property-is":
          return this.printRollPropertyConditional(cond);
        case "combat-comparison":
          return this.printCombatComparison(cond);
        case "special-boolean":
          return this.printSpecialBooleanComparison(cond);
        case "actor-property":
          return this.printActorPropertyBoolean(cond);
        default:
          cond satisfies never;
          return "";
      }
    }

    static printActorPropertyBoolean(cond: NonDeprecatedPrecondition & {type: "boolean"; boolComparisonTarget: "actor-property"}) : string {
      const not =  !cond.booleanState ? "not" : "";
      const target1 = ("conditionTarget" in cond) ? this.translate(cond.conditionTarget, STATUS_SUBTAG_CONDITION_TARGETS) : "";
      const target2 = ("conditionTarget2" in cond) ? this.translate(cond.conditionTarget2, CONDITION_TARGETS): "" ;
      switch (cond.actorProperty) {
        case "has-status": {
          const status = this.translate(cond.status, STATUS_EFFECT_TRANSLATION_TABLE);
          return `${target1} ${not} has status: ${status}`;
        }
        case "has-class": {
          const classes = multiCheckToArray(cond.classId);
          const CharClasses = classes
          .map( id => PersonaDB.getClassById(id)?.name ?? "Unknown class")
          .join(" ,");
          return `${target1} has Class: ${CharClasses}`;
        }
        case "using-meta-pod":
          return `${target1} is using Meta Pod`;
        case "actor-exists":
          return `${target1} is present in scene`;
        case "knows-power": {
          const pwr = PersonaDB.allPowers().get(cond.powerId);
          return `${target1} knows Power ${pwr?.displayedName ?? "UNKNOWN POWER"}`;
        }
        case "shadow-role-is": {
          const shadowRole = this.translate(cond.shadowRole, SHADOW_ROLE);
          return `${target1} role is is ${not} ${shadowRole}`;
        }
        case "has-item-in-inventory": {
          switch (cond.itemCheck) {
            case undefined:
            case "specific-item": {
              const item = PersonaDB.getItemById(cond.itemId);
              return `${target1} ${not} has ${item?.name ?? "Unknown Item"} in Inventory`;
            }
            case "has-tag": {
              const tagList= this.translate(cond.tagId, {
                ...POWER_TAGS,
                ...EQUIPMENT_TAGS
              });
              return `${target1} ${not} has item with tags: ${tagList}`;
            }
            default:
              cond satisfies never;
              return "ERROR (has-tag)";
          }
        }
        case "target-owner-comparison":
          return `${target1} is ${not} equal to ${target2}`;
        case "is-shadow":
          return `${target1} is ${not} enemy type`;
        case "is-pc":
          return `${target1} is ${not} PC type`;
        case "can-switch-persona":
          return `User can switch personas`;
        case "is-same-arcana":
          return `${target1} is ${not} the same arcana as attacker`;
        case "arcana-is": {
          const arcana = this.translate(cond.tarot, TAROT_DECK);
          return `Arcana is ${not} ${arcana}`;
        }
        case "social-target-is": { const link = cond.socialLinkIdOrTarot ? (game.actors.get(cond.socialLinkIdOrTarot as PersonaActor["id"]) as PersonaActor)?.displayedName : "ERROR (social-target-is)";
          return `social Target is ${not} ${link}`;
        }
        case "social-target-is-multi": {
          const actors = multiCheckToArray(cond.socialLinkIdOrTarot)
          .map( x=> x ? (game.actors.get(x as PersonaActor["id"]) as PersonaActor)?.displayedName ?? x : "ERROR (social-target-is-multi)");
          return `social Target is ${not} ${actors.join(", ")}`;
        }
        default:
          cond satisfies never;
          return `ERROR unhandled ${(cond as Record<string, string>)?.actorProperty ?? "unknown property"}`;

      }
    }

    static #printHasTagCond(cond: Precondition & {type: "boolean"; boolComparisonTarget: "has-tag"}): string {
      const not =  !cond.booleanState ? "not" : "";
      const tagName = this.getTagNameForHasTag(cond);
      switch (cond.tagComparisonType) {
        case "actor": {
          const target1 = ("conditionTarget" in cond) ? this.translate(cond.conditionTarget, CONDITION_TARGETS) : "";
          return `${target1} ${not} has Actor Tag: ${tagName}`;
        }
        case undefined:
        case "power":{
          const tagName = this.getTagNameForHasTag(cond);
          return `used power ${not} has power Tag: ${tagName}`;
        }
        case "roll":
          return `roll ${not} has Tag: ${tagName}`;
        case "weapon":
          return `weapon ${not} has Tag: ${tagName}`;
        case "item-used-consumable":
          return `used consumable ${not} has Equipment Tag: ${tagName}`;
        case "considered-item":
          return `possible treasure item ${not} has Tag: ${tagName}`;
        case "status-subtag": {
          const target1 = ("conditionTarget" in cond) ? this.translate(cond.conditionTarget, STATUS_SUBTAG_CONDITION_TARGETS) : "";
          return `${target1} ${not} has Status with subtag Tag: ${tagName}`;
        }
        default:
          cond satisfies never;
          return "ERROR (has-tag)";
      }
    }

    static printPowerHasConditional(cond: Precondition & {type: "boolean"; boolComparisonTarget: "power-has"}) : string {
      const not =  !cond.booleanState ? "not" : "";
      switch (cond.powerProp) {
        case "has-tag": {
          const modCond = {
            ...cond,
            boolComparisonTarget: "has-tag",
            tagComparisonType: "power",
          } as const;
          const tagName = this.getTagNameForHasTag(modCond);
          return `used power ${not} has tag: ${tagName}`;
        }
        case "damage-type-is":{
          const damageType = this.translate(cond.powerDamageType, DAMAGE_TYPES_PLUS_AFFINITY);
          return `Power Damage Type is ${not} ${damageType}`;
        }
        case "power-type-is": {
          const powerType = this.translate(cond.powerType, POWERTYPES);
          return `Power Type is ${not} ${powerType}`;
        }
        case "power-target-type-is": {
          const targetType = this.translate(cond.powerTargetType, TARGETING);
          return `used power targets type is ${not}: ${targetType}`;
        }
        case "power-slot-is": {
          const slot = this.translate(cond.slotType, SLOTTYPES);
          return `Power is ${not} of slot type: ${slot}`;
        }
        case "power-name-is": {
          const power = PersonaDB.getPower(cond.powerId);
          const powerName = power?.name ?? "ERROR (power-name-is)";
          return `Power is ${powerName}`;
        }
        case "is-consumable":
          return `Usable is Consumable Item`;
        case "power-targets-defense":
          return `Power Targets ${not} ${this.translate(cond.defense, DEFENSE_TYPES)}`;
        default:
          cond satisfies never;
          return "ERROR (power targets defense)";
      }

    }

    static printRollPropertyConditional(cond: Precondition & {type: "boolean"; boolComparisonTarget: "roll-property-is"}) : string {
      const not =  !cond.booleanState ? "not" : "";
      switch (cond.rollProp) {
        case "is-critical":
          return `${not} critical hit/success`;
        case "is-hit":
          return `${not} hit/success`;
        case "is-within-ailment-range":
          return `Attack Roll hits and is ${not} within ailment range`;
        case "is-within-instant-death-range":
          return `Attack roll hits and is ${not} within instant death range`;
        case "is-fumble":
          return `is ${not} Fumble`;
        case "is-evade":
          return `is ${not} Evaded`;
        case "is-any-full-miss":
          return `is ${not} a Full Miss`;
        case "is-basic-miss":
          return `is ${not} a Basic Miss`;
        default:
          cond.rollProp satisfies never;
          return "ERROR (roll-property-is)";
      }
    }

    static printCombatComparison(cond: Precondition & {type: "boolean"; boolComparisonTarget: "combat-comparison"}) : string {
      const target1 = ("conditionTarget" in cond) ? this.translate(cond.conditionTarget, CONDITION_TARGETS) : "";
      const target2 = ("conditionTarget2" in cond) ? this.translate(cond.conditionTarget2, CONDITION_TARGETS): "" ;
      const not =  !cond.booleanState ? "not" : "";
      switch (cond.combatProp) {
        case "in-combat":
          return `is ${not} in combat`;
        case "is-dead":
          return `${target1} is ${not} dead`;
        case "struck-weakness":
          return `attack ${not} targets a weakness`;
        case "is-distracted":
          return `${target1} is ${not} distracted`;
        case "engaged":
          return `${target1} is ${not} engaged with anyone`;
        case "engaged-with":
          return `${target1} is ${not} engaged with ${target2}`;
        case "is-vulnerable-to":
        case "is-resistant-to": {
          const vulnOrResist = cond.combatProp == "is-resistant-to" ? "resistant" : "weak";
          const damageType = this.translate(cond.powerDamageType, DAMAGE_TYPES_PLUS_AFFINITY);
          return `${target1} is ${not} ${vulnOrResist} to ${damageType}`;
        }
        case "is-enemy":
          return `${target1} is ${not} enemy of ${target2}`;
        case "in-melee-with":
          return `${target1} is ${not} in melee range of ${target2}`;

        case "combat-result-is":
          return `Combat Result is ${cond.combatOutcome}`;
        default:
          cond satisfies never;
          return "ERROR (combat-comparison)";
      }
    }

    static printSpecialBooleanComparison(cond: Precondition & {type: "boolean"; boolComparisonTarget: "special-boolean"}) : string {
      switch (cond.specialType) {
        case "farming-can-harvest":
          return "Can harvest crops";
        case "farming-can-plant":
          return "Can Plant crops";
        case "room-has-secret":
          return "Room has secret";
        case "room-has-hazard":
          return "Room has Hazard";
        case "room-has-modifier": {
          const mod = PersonaDB.getSceneAndRoomModifiers().find(x=> x.id == cond.roomModifierId)?.displayedName ?? "ERROR (room-has-modifier)" ;
          return `Room Has Room Trait: ${mod}`;
        }
        case "social-abilities-allowed":
          return "Social abilities allowed";
        default:
          cond satisfies never;
          return "ERROR (special-boolean)";
      }
    }

    static getTagNameForHasTag(cond: Precondition & {type: "boolean"} & {boolComparisonTarget: "has-tag"}): string {
      switch (cond.tagComparisonType) {
        case undefined:
        case "power": {
          return this.translate(cond.powerTag, POWER_TAGS);
        }
        case "actor":
          return this.translate(cond.creatureTag, CREATURE_TAGS);
        case "roll":
          return this.translate (cond.rollTag, ROLL_TAGS_AND_CARD_TAGS);
        case "weapon":
          return this.translate (cond.rollTag, WEAPON_TAGS);
        case "item-used-consumable":
          return this.translate(cond.powerTag as keyof typeof EQUIPMENT_TAGS, EQUIPMENT_TAGS);
        case "considered-item":
          return this.translate(cond.itemTag as keyof typeof EQUIPMENT_TAGS, EQUIPMENT_TAGS);
        case "status-subtag": {
          return this.translate(cond.statusSubTagId, {});
        }
        default:
          cond satisfies never;
          return "ERROR (get has-Tag)";
      }
    }

    private static printNumericCond(cond: NonDeprecatedPrecondition & {type: "numeric"}) : string {
      const endString = (cond: Precondition & {type: "numeric"} , derivedVar?: string) => {
        if (!("comparator" in cond)) { return "ERROR (no comparison in Numeric)"; }
        switch (cond.comparator) {
          case "odd":
            return "is Odd";
          case "even":
            return "is Even";
          case "==":
          case "!=":
          case ">=":
          case ">":
          case "<":
          case "<=":
            if ("num" in cond && cond.num != undefined) {
              return `${cond.comparator} ${this.printConsequenceAmount(cond.num)}`;
            } else {
              return `${cond.comparator} ${derivedVar}`;
            }
          case "range":
            return `between ${this.printConsequenceAmount(cond.num)} and ${cond.high}`;
          default:
            cond satisfies never;
            return "ERROR (unknown numeric comparator)";
        }
      };
      switch (cond.comparisonTarget) {
        case "natural-roll":
          return `natural roll ${endString(cond)}`;
        case "activation-roll":
          return `activation Roll ${endString(cond)}`;
        case "total-roll":
          return `Roll Total ${endString(cond)}`;
        case "talent-level":
          return `Talent Level ${endString(cond)}`;
        case "social-link-level": {
          try {
            const situation = PersonaSocial.currentSocialCardExecutor?.cardData?.situation;
            if (!situation) {return "ERROR (SL level)";}
            const socialTarget = getSocialLinkTarget (cond.socialLinkIdOrTarot, situation, null);
            const name = socialTarget ? socialTarget.displayedName : cond.socialLinkIdOrTarot;
            return `${name} SL ${endString(cond)}`;
          } catch (e) {
            PersonaError.softFail(e as Error, cond);
            return "ERROR (SL level)";
          }
        }
        case "student-skill": {
          const skill = this.translate(cond.studentSkill!, STUDENT_SKILLS);
          return `${skill} ${endString(cond)}`;
        }
        case "character-level":
          return `Character Level ${endString(cond)}`;
        case "has-resources":
          return `Resources ${endString(cond)}`;
        case "resistance-level": {
          const resist = this.translate(cond.resistLevel, RESIST_STRENGTHS);
          const damage = this.translate(cond.element, DAMAGE_TYPES_PLUS_AFFINITY);
          return `${damage} resistance ${endString(cond, resist)}`;
        }
        case "status-resistance-level": {
          const resist = this.translate(cond.resistLevel, RESIST_STRENGTHS);
          if (cond.status == "triggering") {
            return "Triggering Status";
          }
          const status = this.translate(cond.status, STATUS_EFFECT_TRANSLATION_TABLE);
          return `${status} resistance ${endString(cond, resist)}`;
        }
        case "health-percentage":
          return `Health Percentage ${endString(cond)}`;
        case "magic-percentage":
          return `Magic Percentage ${endString(cond)}`;
        case "clock-comparison":
          return `Clock ${cond.clockId} ${endString(cond)}`;
        case "energy":
          return `Shadow Energy ${endString(cond)}`;

        case "socialRandom":
          return `Social Card d20 ${endString(cond)}`;
        case "inspirationWith":
          return `Has Inspiration With Link ??? ${endString(cond)}`;
        case "itemCount": {
          const item = PersonaDB.getItemById(cond.itemId);
          return `Has Amount of ${item?.name ?? "UNKNOWN"} ${endString(cond)}`;
        }
        case "opening-roll":
          return `Opening Roll natural value ${endString(cond)}`;
        case "links-dating":
          return `Amount of people being dated ${endString(cond)}`;
        case "round-count":
          return `Round Count ${endString(cond)}`;
        case "total-SL-levels":
          return `Total SL levels among all PCs ${endString(cond)}`;
        case "combat-result-based": {
          const combatResult = this.printCombatResultString(cond);
          return `${combatResult} ${endString(cond)}`;
        }
        case "num-of-others-with":
          //TODO: put in special condition
          return `Number of ${cond.group} that meet Special Condition ${endString(cond)}`;
        case "progress-tokens-with":
          return `Progress tokens with ${cond.conditionTarget} is ${endString(cond)}`;
        case "variable-value":
          return `Value of ${cond.varType} variable named ${cond.variableId} is ${endString(cond)}`;
        case "scan-level":
          return `Scan level of ${cond.conditionTarget} ${endString(cond)}`;
        case "advanced-number": {
          const operand1 =  this.printConsequenceAmount(cond.comparisonVal);
          return `${operand1} ${endString(cond)}`;
        }
        default:
          cond satisfies never;
          return "UNKNOWN CONDITION";
      }
    }

    static printCombatResultString(cons : CombatResultComparison): string {
      const non = cons.invertComparison ? "non-" : "";
      switch (cons.resultSubtypeComparison) {
        case "total-hits":
          return `Number of ${non}Misses`;
        case "total-knocks-down":
          return `Number of ${non}Knockdowns`;
        default:
          cons.resultSubtypeComparison satisfies never;
          return "ERROR (combat result comparison)";
      }
    }

    static printConsequences(cons: readonly (Consequence | ConsequenceC)[] ) : string {
      if (cons == undefined) {return "ERROR (undefined)";}
      const printables = cons.map( c=> c instanceof ConsequenceC ? c.cons : c);
      return ConditionalEffectManager.getConsequences(printables, null , null, null)
        .map(x=> this.printConsequence(x))
        .filter(x => x)
        .join (", ");
    }

    static printConsequence (cons: NonDeprecatedConsequence) : string {
      switch (cons.type) {
        case "none":
          return "";
        case "modifier-new": {
          const modifiers = this.translate(cons.modifiedFields, MODIFIERS_TABLE);
          return `${modifiers}: ${this.printConsequenceAmount(cons.amount)}`;
        }
        case "modifier-v2": {
          const modifiers = this.translate(cons.modTarget, MODIFIER_V2_TARGET);
          return `${modifiers}: ${this.printConsequenceAmount(cons.amount)}`;
        }
        case "expend-item":
          return `expend item`;
        case "other-effect":
          return this.#printOtherEffect(cons);
        case "set-flag":
          return `${cons.flagState ? "set" : "clear"} Flag ${cons.flagId}`;
        case "inspiration-cost":
          return `Inpsiration Cost : ${cons.amount}`;
        case "display-msg":
          return `Display Msg: ${cons.msg?.trim()}`;
        case "social-card-action":
          return this.#printSocialCardAction(cons);
        case "dungeon-action":
          return this.#printDungeonAction(cons);
        case "raise-resistance": {
          const resistType = this.translate(cons.resistType, DAMAGE_TYPES_PLUS_AFFINITY);
          const resistLevel = this.translate(cons.resistanceLevel, RESIST_STRENGTHS);;
          return `Raise ${resistType} Resistance ${resistLevel}` ; }
        case "lower-resistance" : {
          const resistType =this.translate(cons.resistType, DAMAGE_TYPES_PLUS_AFFINITY);
          const resistLevel = this.translate(cons.resistanceLevel, RESIST_STRENGTHS);;
          return `Lower ${resistType} Resistance ${resistLevel}` ;
        } case "use-power": {
          const power = PersonaDB.getPower(cons.powerId);
          return `Use Power ${power?.name}`;
        }
        case "alter-mp":
          return this.#printMPAlter(cons);
        case "modifier": {
          const modified = this.translate(cons.modifiedField, MODIFIERS_TABLE);
          const amount = this.printConsequenceAmount(cons.amount);
          return `${modified} ${amount}`;
        }
        case "raise-status-resistance":
          return `${this.translate(cons.resistanceLevel, RESIST_STRENGTHS)} status ${this.translate(cons.statusName, STATUS_EFFECT_TRANSLATION_TABLE)}`;
        case "combat-effect":
          return this.#printCombatEffect(cons);
        case "alter-fatigue-lvl":
          return `Alter Fatigue Level ${cons.amount}`;
        case "alter-variable":
          if (cons.operator != "set-range") {
            return `Alter ${cons.varType} Variable ${cons.variableId} : ${cons.operator} ${this.printConsequenceAmount(cons.value)}`; } else {
              return `Alter ${cons.varType} Variable ${cons.variableId} : ${cons.operator} ${cons.min} - ${cons.max}`; }
        case "perma-buff":
          return `Add Permabuff ${cons.buffType} :${cons.value}`;
        case "gain-levels": {
          const gainTarget =this.translate(cons.gainTarget, LEVEL_GAIN_TARGETS);
          return `Gain ${cons.amount} Levels for ${gainTarget}`;
        }
        case "trigger-event-cons":
          return this._printTriggerEventCons(cons);
        case "inventory-action":
          return this.printInventoryAction(cons);
        case "sfx":
          return this._printSFX(cons);
        default:
          cons satisfies never;
          return "ERROR (combat cons)";
      }
    }

    private static _printSFX(cons: Consequence & {type: "sfx"}) : string {
      switch (cons.sfxType) {
        case "play-sound":
          return `Play Sound: ${cons.fileName} (${cons.volume})`;
        case "play-animation" :
          return `Play Animation: ${cons.fileName} on ${cons.applyTo}`;
        case "floating-text":
          return `Floating Text on ${cons.applyTo}`;
        default:
          cons satisfies never;
          return "ERROR (print SFX)";
      }

    }

    private static _printTriggerEventCons (cons: Consequence & {type: "trigger-event-cons"}) : string{
      switch (cons.eventMod) {
        case "cancel":
          return `Cancel Triggering Event`;
        case "set-roll-result":
          return `Set Roll Result to ${cons.result}`;
        case "allow-as-opener":
          return `Allow triggeringPower as opener`;
        default:
          cons satisfies never;
          return "ERROR (trigger-event response)";
      }
    }

    private static printInventoryAction (cons: Consequence & {type: "inventory-action"}) {
      switch (cons.invAction) {
        case "harvest-crops":
          return "Harvest grown crops";
        case "steal-food":
          return "Steal random food/drink item";
      }
      const amount = this.printConsequenceAmount(cons.amount);
      switch (cons.invAction) {
        case "add-item": {
          return `Add ${amount} item`;
        }
        case "add-treasure": {
          const treasureLevel = this.printConsequenceAmount(cons.treasureLevel);
          return `Add ${amount} Treasure ${treasureLevel} , treasure Modifier:  ${cons.treasureModifier}, minLevel ${cons.minLevel}`;
        }
        case "remove-item":
          return `remove ${amount} item`;
        case "add-card-item":
          return `add ${amount ?? 1} of card Item`;
        case "plant-crops": {
          const itemName = PersonaDB.getItemById(cons.cropId)?.name ?? "ERROR (plant-crops)";
          const daysToGrow = this.printConsequenceAmount(cons.daysToGrow);
          return `Plant ${amount} ${itemName} (growth Time ${daysToGrow})`;
        }
        default:
          cons satisfies never;
          return "ERROR (inventory action)";
      }
    }


    private static printConsequenceAmount(consAmt: ConsequenceAmount) : string {
      try {
        if (consAmt == undefined) {return 'undefined';}
        if (typeof consAmt =="number") {return String(consAmt);}
        switch (consAmt.type) {
          case "constant":
            return String(this.signedAmount(consAmt.val));
          case "random-range":
            return `Random (${consAmt.min} - ${consAmt.max})`;
          case "operation":
            return this.printConsAmountOperation(consAmt);
          case "variable-value":
            return `Variable: ${consAmt.varType} ${consAmt.variableId}`;
          case "item-property":
            return `${this.translate(consAmt.property, ITEM_PROPERTIES)} of ${consAmt.itemTarget} - $`;
          case "situation-property":
            return `${this.translate(consAmt.property, SITUATION_PROPERTIES)}`;
          case "actor-property":
            return `${this.translate(consAmt.property, CONSEQUENCE_AMOUNT_ACTOR_PROPERTIES)}`;
          case "bonus-property": {
            const target = this.translate(consAmt.target, CONDITION_TARGETS);
            const prop = `${this.translate(consAmt.modTarget, MODIFIER_V2_TARGET)}`;
            return `${target}'s ${prop} bonus`;
          }
          case "special-property": {
            const prop = `${this.translate(consAmt.specialProp, SPECIAL_PROPERTIES)}`;
            return `${prop}`;
          }
          default:
            consAmt satisfies never;
        }
        return `Unknown Complex Consequence Amount`;
      } catch (e) {
        PersonaError.softFail(e as Error, consAmt);
        return `ERROR (cons amount)`;
      }
    }

    static printConsAmountOperation( consAmt: ConsequenceAmountV2 & {type: "operation"} ) :string {
      const v1 = this.printConsequenceAmount(consAmt.amt1);
      const v2 = this.printConsequenceAmount(consAmt.amt2);
      switch (consAmt.operator) {
        case "add":
          return `${v1} + ${v2}`;
        case "subtract":
          return `${v1} - ${v2}`;
        case "divide":
          return `${v1} / ${v2}`;
        case "multiply":
          return `${v1} * ${v2}`;
        case "modulus":
          return `${v1} % ${v2}`;
        default:
          consAmt.operator satisfies never;
          return "ERROR (cons amount operation)";
      }
    }

    static #printCombatEffect( cons: Consequence & {type: "combat-effect"}) : string {
      switch (cons.combatEffect) {
        case "auto-end-turn":
          return `Automatically End Turn`;
        case "damage":
          return this.printDamageConsequence(cons);
        case "addStatus": {
          const status = this.translate(cons.statusName, STATUS_EFFECT_TRANSLATION_TABLE);
          const dur = cons.statusDuration;
          if (!dur) {return `ERROR (add-status)`;}
          const duration = this.translate(dur, STATUS_EFFECT_DURATION_TYPES);
          return `Add Status ${status} (${duration})`;
        } case "removeStatus": {
          const status = this.translate(cons.statusName, STATUS_EFFECT_TRANSLATION_TABLE);
          return `Remove Status ${status}`;
        }
        case "extraAttack":
          return `extra attack`;
        case "extraTurn":
          return `Take an extra turn`;
        case "scan":
          return `Scan Target Level ${cons.amount}`;
        case "alter-energy":
          return `Energy ${cons.amount}`;
        case "apply-recovery":
          return `Apply Recovery`;
        case "alter-theurgy":
          return `Alter Theurgy ${cons.amount}`;
        case "set-cooldown":
          return `Set Power Cooldown : ${cons.durationRounds} rounds`;
        case "add-power-tag-to-attack": {
          const tag = PersonaItem.resolveTag(cons.powerTag);
          return `Add Power Tag To Attack : ${tag instanceof PersonaItem ? tag.name : tag}`;
        }
        case "escape-combat":
          return `Escape Combat`;
        case "summon": {
          const shadow = PersonaDB.getActorById(cons.shadowId);
          return `Summon ${shadow?.name ?? "TARGET NOT FOUND"}`;
        }
        case "removeStatusBySubtag": {
          const tags = this.translate(cons.tagId, {});
          return `Remove Status with subtag (${tags})`;
        }
        case "instant-kill": {
          return `Instant Kill`;
        }
        case "set-as-interrupt-combatant": {
          return `Set ${cons.applyTo} as interrupt combatant`;
        }
        default:
          cons satisfies never;
          return "ERROR (combat-effect)";
      }
    }

    static #printOtherEffect(cons: Consequence & {type:"other-effect"}) : string {
      switch (cons.otherEffect) {
        case "search-twice":
          return "search Twice";
        case "ignore-surprise":
          return "Ignore Surprise";
        case "add-power-to-list": {
          const grantedPower = PersonaDB.getPower(cons.id);
          return `Add power to list ${grantedPower?.displayedName?.toString() ?? "ERROR (add-power-to-list)"}`;
        }
        case "add-talent-to-list": {
          const grantedTalent = PersonaDB.getItemById(cons.id) as Talent;
          return `Add Talent to list ${grantedTalent?.displayedName?.toString() ?? "ERROR(add-talent-to-list)"}`;
        }
        case "teach-power": {
          if (cons.randomPower) {
            return "Random Power";
          } else {
            const power = PersonaDB.getPower(cons.id);
            return `Teach Power ${power?.displayedName?.toString() ?? "ERROR (Teach power)"}`;
          }
        }
        case "add-creature-tag": {
          const tag = this.translate(cons.creatureTag, CREATURE_TAGS);
          return `Add ${tag} tag`;
        }
        case "add-room-effect":{
          if (!cons.randomEffect) {
            const RE = PersonaDB.getRoomModifiers().find( x=> x.id == cons.roomEffectId);
          if (!RE) {
            return "ERROR (add-room-effect)";
          }
          return `add ${RE.name} to Room`;
          } else {
            return `Add Random Room effect from group ${cons.roomEffectGroup}`;
          }
        }
        case "grant-persona":{
          const personaName = PersonaDB.getActor(cons.id)?.name || "ERROR (grant-persona)";
          return `grant Persona: ${personaName}`;
        }
        case "swap-teammate-in-combat":
          return `Swap Teammate in Battle`;
        case "flip-buffs":
          return `Flip Buffs/Debuffs `;
        default:
          cons satisfies never;
          return "ERROR (other-effect)";
      }
    }

    static #printSocialCardAction(cons: Consequence & {type:"social-card-action"}) : string {
      let signedAmount;
      if ("amount" in cons){
        signedAmount = this.printConsequenceAmount(cons.amount);
      }
      switch (cons.cardAction) {
        case "stop-execution":
          return `stop card execution`;
        case "exec-event":
          return `Execute Event Chain ${cons.eventLabel}`;
        case "inc-events":
          return `Remaining events ${signedAmount}`;
        case "gain-money":
          return `Resources ${signedAmount}`;
        case "modify-progress-tokens":
          return `Progress Tokens ${signedAmount}`;
        case "alter-student-skill": {
          const skill = this.translate(cons.studentSkill, STUDENT_SKILLS);
          return `${skill} ${signedAmount}`;
        }
        case "modify-progress-tokens-cameo":
          return `Cameo Progress Tokens ${signedAmount}`;
        case "replace-card-events":
          return `Replace Card Events with events of card ${cons.cardId}`;
        case "add-card-events-to-list":
          return `Add Card Events card ${cons.cardId}`;
        case "set-temporary-variable":
          if (cons.operator != "set-range") {
            return `${cons.operator} ${cons.value} to social variable ${cons.variableId}`;
          } else {
            return `${cons.operator} ${cons.min} - ${cons.max} to social variable ${cons.variableId}`;
          }
        case "card-response":
          return `Chat Response`;
        case "append-card-tag":
          return `Add card tag: ${cons.cardTag}`;
        case "remove-cameo":
          return `Remove Cameo(s) from scene`;
        case "set-social-card-item":
          return `set social card item`;
        case "event-chain":
          return `Alter Event chain ${cons.chainAction}`;
        case "expend-downtime-actions":
          return `Expend all downtime actions`;
        case "alter-minor":
          return `Minor Actions change: ${signedAmount}`;
        case "alter-major":
          return `Standard Downtime Actions change: ${signedAmount}`;
        default:
          cons satisfies never;
          return "ERROR (social-card-action)";
      }
    }

    static #printDungeonAction(cons: Consequence & {type :"dungeon-action"}) : string {
      const signedAmount = "amount" in cons ? this.signedAmount(cons.amount) : 0;
      switch (cons.dungeonAction) {
        case "roll-tension-pool":
          return "Roll Tension pool";
        case "modify-tension-pool":
          return "Modify Tension Pool";
        case "modify-clock": {
          const clock = cons.clockId;
          return `${clock} ticks ${signedAmount}`;
        }
        case "close-all-doors":
          return `Close All Doors`;
        case "change-scene-weather":
          return `Change Scene Weather to ${cons.sceneWeatherType}`;
        case "set-clock": {
          const clock = cons.clockId;
          return `${clock} set to ${signedAmount}`;
        }
        case "rename-scene-clock": {
          return `Change Scene Clock details`;
        }
        case "disable-region": {
          return `Render Region Inactive`;
        }
        case "remove-all-room-modifiers": {
          return "Remove All Room Modifiers";
        }
        default:
          cons satisfies never;
          return "ERROR (dungeon action)";
      }
    }

    static #printMPAlter(cons: Consequence & {type: "alter-mp"}): string {
      const signedAmount = this.printConsequenceAmount(cons.amount);
      switch (cons.subtype) {
        case "direct":
          return `MP ${signedAmount}`;
        case "percent-of-total":
          return `MP Cost ${signedAmount} % of total`;
        default:
          cons.subtype satisfies never;
          return "ERROR (mp alter)";
      }
    }

    static signedAmount(amt?: number): string {
      if (typeof amt != "number" ) {return "";}
      return amt > 0 ?`+${amt}` : `${amt}`;
    }

    static printDamageConsequence(cons: Consequence & {type: "combat-effect",combatEffect:"damage"}) : string {
      const damageType = "damageType" in cons ? this.translate(cons.damageSubtype, DAMAGE_SUBTYPES): "";
      switch (cons.damageSubtype) {
        case "constant":
          return `${this.printConsequenceAmount(cons.amount)} ${damageType} damage`;
        case "high":
          return `High Damage`;
        case "odd-even":
          return `Odd/Even Damage`;
        case "low":
          return `Low Damage`;
        case "allout":
          return `All Out Attack Damage`;
        case "multiplier":
          return `Damage Multiplier ${this.printConsequenceAmount(cons.amount)}`;
        case "percentage":
          return `damage/healing ${this.printConsequenceAmount(cons.amount)}% of target MHP`;
        case "mult-stack":
          return `Damage Multiplier (stacking) ${this.printConsequenceAmount(cons.amount)}`;
        case "percentage-current":
          return `damage/healing ${this.printConsequenceAmount(cons.amount)}% of target HP`;
        case "set-to-const":
          return `Set HP to ${this.printConsequenceAmount(cons.amount)}`;
        case "set-to-percent":
          return `Set HP to ${this.printConsequenceAmount(cons.amount)}%`;
        default:
          cons satisfies never;
          return "ERROR (damage cons)";
      }
    }

  }
