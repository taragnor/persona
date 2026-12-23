import { CalculatedRange } from "./combat-engine.js";
import { DAMAGETYPES, RealDamageType } from "../../config/damage-types.js";
import { FinalizedCombatResult } from "./finalized-combat-result.js";
import { ConsequenceProcessed } from "./persona-combat.js";
import { ConsequenceAmount, LocalEffect, NewDamageConsequence } from "../../config/consequence-types.js";
import { DamageCalculation } from "./damage-calc.js";
import { PersonaItem} from "../item/persona-item.js";
import { OtherEffect } from "../../config/consequence-types.js";
import { StatusEffect } from "../../config/consequence-types.js";
import { ValidSound } from "../persona-sounds.js";
import { PersonaError } from "../persona-error.js";
import { PToken } from "./persona-combat.js";
import { PersonaCombat } from "./persona-combat.js";
import { PersonaDB } from "../persona-db.js";
import { PersonaActor } from "../actor/persona-actor.js";
import {ConsequenceAmountResolver} from "../conditionalEffects/consequence-amount.js";
import {ATTACK_RESULT} from "../../config/attack-result-config.js";
import {PersonaAE, StatusDuration} from "../persona-ae.js";
import {ResolvedRollBundle} from "../roll-bundle.js";
import {getSocialLinkTarget, getSourceDType, multiCheckToArray} from "../conditionalEffects/preconditions.js";
import {checkSituationProp} from "../../config/situation.js";
import {PersonaSettings} from "../../config/persona-settings.js";
import {ConsequenceC} from "../conditionalEffects/consequence-class.js";
import {StringUtilities} from "../utility/string-utility.js";
import {TagManager} from "../tag-manager.js";

declare global {
	interface SocketMessage {
		"COMBAT_RESULT_APPLY" : {resultObj : string; sender: User["id"];}
		"COMBAT_RESULT_APPLIED": CombatResult["id"];
	}
}

export class CombatResult  {
	static lastId = 0;
	id : number;
	attacks: Map<AttackResult, ActorChange<ValidAttackers>[]> = new Map();
	escalationMod: number = 0;
	costs: ActorChange<ValidAttackers>[] = [];
	sounds: {sound: ValidSound, timing: "pre" | "post"}[] = [];
	globalOtherEffects: Sourced<OtherEffect>[] = [];
  globalLocalEffects: Sourced<LocalEffect>[] = [];
  activationRoll: U<number>;

  constructor(atkResult ?: AttackResult | null) {
    this.id = ++CombatResult.lastId;
    if (atkResult) {
      this.attacks.set(atkResult, []);
    }
  }

	finalize(): FinalizedCombatResult {
		return new FinalizedCombatResult(this);
	}

  findEffects<T extends Sourced<OtherEffect | LocalEffect>["type"]>(effectType: T): (Sourced<OtherEffect | LocalEffect> & {type:T})[] {
    const arr = [] as (Sourced<OtherEffect | LocalEffect> & {type:T})[];
    for (const v of this.attacks.values()) {
      for (const eff of v.flatMap(chg => chg.otherEffects) ) {
        if (eff.type == effectType) {
          arr.push(eff as Sourced<OtherEffect> & {type:T});
        }
      }
    }
    for (const eff of this.costs.flatMap(chg => chg.otherEffects) ) {
      if (eff.type == effectType) {
        arr.push( eff as Sourced<OtherEffect> & {type:T});
      }
    }
    for (const eff of this.globalLocalEffects) {
      if (eff.type == effectType) {
        arr.push( eff as Sourced<LocalEffect> & {type:T});
      }
    }
    return arr;
  }

	addSound(sound: ValidSound, timing: this["sounds"][number]["timing"]) {
		this.sounds.push({sound, timing});
	}

  #getDamageCalc(cons: Sourced<NewDamageConsequence>, situation: Situation, effect: U<ActorChange<ValidAttackers>>) : U<DamageCalculation> {
    if (!effect) {return undefined;}
    const damageType = CombatResult.getDamageTypeFromCons(cons, situation);
    if (damageType == undefined) {
      // eslint-disable-next-line no-debugger
      debugger;
      PersonaError.softFail("Damage Type is undefined on this consequence", cons, effect, situation);
      return undefined;
    }
    if (effect.damage[damageType]) {
      return effect.damage[damageType];
    }
    const damageCalc =  new DamageCalculation(damageType);
    effect.damage[damageType] = damageCalc;
    return damageCalc;
  }

  #getEffect(target: ValidAttackers | undefined) : U<ActorChange<ValidAttackers>> {
    if (!target) {return undefined;}
    return {
      actor: target.accessor,
      otherEffects: [],
      damage: {},
      addStatus: [],
      removeStatus: [],
      localEffects: []
    };
  }

	private addEffect_damage(
		cons: Readonly<Cons> & {type : "combat-effect", combatEffect:"damage"},
		situation: Situation,
		effect: ActorChange<ValidAttackers>,
		target: ValidAttackers,
	) {
		if (!target) {return;}
		switch  (cons.damageSubtype) {
			case "set-to-percent":
			case "set-to-const": {
				if (!effect) {return;}
				const sourced = ConsequenceAmountResolver.extractSourcedAmount(cons);
				const amount = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situation);
				if (amount == undefined) {
					PersonaError.softFail("Can't resolve Consequence Amount.", cons.amount);
					return;
				}
				effect.otherEffects.push( {
          ...cons,
          amount,
				});
				break;
			}
			case "constant":
			default: {
				if (cons.amount != undefined && typeof cons.amount == "object") {
					const sourced = ConsequenceAmountResolver.extractSourcedAmount(cons as typeof cons & {amount: ConsequenceAmount});
					const amount = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situation);
					if (amount == undefined) {
            const realSource = cons.realSource ? PersonaDB.find(cons.realSource) : undefined;
						PersonaError.softFail(`ConsAmount is undefiend in Damage Effect ${cons.damageSubtype} of ${realSource?.name ?? "No Real Source"}`);
						return;
					}
					cons = {
						...cons,
						amount : amount,
					};
				}
				const damageCalc = this.#getDamageCalc(cons, situation, effect);
				if (!damageCalc) {break;}
				damageCalc.addConsequence(cons, target);
				break;
			}
		}
	}

  private addEffect_combatEffect( cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "combat-effect"}, effect: ActorChange<ValidAttackers>, target: U<ValidAttackers>, situation: Readonly<Situation>) {
    if (!target && checkSituationProp(situation, "target")) {
      const sitTarget = PersonaDB.findActor<PersonaActor>(situation.target);
      if (sitTarget.isValidCombatant()) {
        target = sitTarget;
      }
    }
    switch (cons.combatEffect) {
      case "damage":
        if (!effect || !target) {break;}
        this.addEffect_damage(cons, situation, effect, target);
        break;
      case "addStatus": {
        this.addEffect_combatEffect_addStatus(cons, effect, target, situation);
        break;
      }
      case "removeStatus": {
        if (!effect || !target) {break;}
        const statuses= multiCheckToArray(cons.statusName)
        .filter (id=> target.hasStatus(id));
        if (statuses.length == 0) { break; }
        for (const id of statuses) {
          // if (target && target?.hasStatus(id)) {
          effect.removeStatus.push({
            id,
          });
          // }
        }
        break;
      }
      case "removeStatusBySubtag": {
        if (!effect || !target) {break;}
        const tags= multiCheckToArray(cons.tagId)
        .map (t=> TagManager.resolveTag(t))
        .filter (t=> t instanceof PersonaItem);
        const statusesToRemove= target
        .getStatusesWithSubTag(tags)
        .map (x=> ({id: x.id}));
        effect.removeStatus.push(...statusesToRemove);
        break;
      }
      case "extraAttack": {
        if (!effect) {
          PersonaError.softFail("No effect to extra attack, can't iadd");
          break;
        }
        effect.otherEffects.push({
          ...cons,
        });
        break;
      }
      case "extraTurn": {
        if (checkSituationProp(situation, "usedPower")) {
          const user = situation.user ? PersonaDB.findActor(situation.user) : null;
          const power = PersonaDB.findItem(situation.usedPower);
          const persona = user?.persona() ?? null;
          if (power.isOpener(persona)) {break;}
          if (power.isFreeAction(persona)) {break;}
          if (power.isTeamwork()) {break;}
        }
        if (!effect) {break;}
        const combat = PersonaCombat.combat;
        if (!combat || combat.isSocial) {break;}
        if (effect.addStatus.some( x=> x.id =="bonus-action")) {
          break;
        }
        effect.addStatus.push({
          id: "bonus-action",
          duration: {
            dtype:  "UEoT",
            anchorHolder: effect.actor,
          },
        });
        if (target != combat.combatant?.actor) {
          effect.otherEffects.push({
            type: "combat-effect",
            combatEffect: "set-as-interrupt-combatant",
            applyTo: "target",
            source: undefined,
            realSource: undefined,
            owner: undefined,
          });
        }
        break;
      }
      case "scan":
        if (!effect) {break;}
        effect.otherEffects.push( {
          ...cons,
          amount: cons.amount ?? 1,
          downgrade: cons.downgrade ?? false,
        });
        break;
      case "auto-end-turn":
        if (!effect) {break;}
        effect.otherEffects.push(cons);
        break;
      case "alter-theurgy": {
        if (!effect) {break;}
        const amount = ConsequenceAmountResolver.resolveConsequenceAmount(cons.amount ?? 0, situation) ?? 0;
        effect.otherEffects.push( {
          ...cons,
          amount,
        });
        break;
      }
      case "alter-energy": {
        if (!effect) {break;}
        let amount = ConsequenceAmountResolver.resolveConsequenceAmount(cons.amount ?? 0, situation) ?? 0;
        if (amount> 0) {
          const situation = {
            user: effect.actor,
          };
          const actor = PersonaDB.findActor(effect.actor);
          const mult = actor.basePersona.getBonuses("energy-gained-multiplier").total(situation, "percentage");
          amount *= mult;
        }
        effect.otherEffects.push( {
          ...cons,
          amount,
        });
        break;
      }
      case "apply-recovery":
        effect.otherEffects.push( {
          ...cons,
        });
        break;
      case "set-cooldown":
      case "escape-combat":
      case "summon":
      case "instant-kill":
        effect.otherEffects.push( cons);
        break;
      case "add-power-tag-to-attack":
        break;
      case "set-as-interrupt-combatant":
        effect.otherEffects.push( {
          ...cons,
        });
        break;
      default:
        cons satisfies never;
    }
  }

   addCost<T extends ValidAttackers>(actor: T, cons: ActorChange<T>["otherEffects"][number]) {
    const change = {
      actor: actor.accessor,
      otherEffects: [cons],
      damage: {},
      addStatus: [],
      removeStatus: [],
      localEffects: []
    } satisfies ActorChange<PersonaActor>;
    this.costs.push(change);
  }

  addEffect(atkResult: AttackResult | null | undefined, target: ValidAttackers | SocialLink | "global", cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]>, situation : Readonly<Situation>) : void {
    try {
      this._addEffect(atkResult, target, cons, situation);
    } catch (e) {
      PersonaError.softFail(e as Error, `Error Resolving CombatResult addEffect for ${cons.type}`, target, cons);
    }
  }

  private _addEffect(atkResult: AttackResult | null | undefined, target: ValidAttackers | SocialLink | "global", cons: Readonly<Cons>, situation : Readonly<Situation>) : void {
    if (target == undefined) {
      target = this.secondaryTargetChecks(situation, cons);
    }
    const effect = target && target != "global" && target.isValidCombatant() ? this.#getEffect(target): undefined;
    switch (cons.type) {
      case "none":
        break;
      case "expend-item": {
        const item = cons.source ?? cons.realSource ? PersonaDB.find(cons.source! ?? cons.realSource!) : undefined;
        if (! (item instanceof PersonaItem)) {
          const msg = "Illegal target for expend item";
          PersonaError.softFail(msg, item, cons);
          break;
        }
        if( !(item.isConsumable() || item.isCardItem())) {
          const msg = "Illegal target for expend item";
          PersonaError.softFail(msg, item, cons);
          break;
        }
        if (!item.parent) {
          const msg =`Item to expend: ${item.name} has no parent`;
          PersonaError.softFail(msg, item, cons);
          break;
        }
        this.addCost(item.parent as ValidAttackers, cons);
        break;
      }
      case "modifier":
      case "modifier-new":
      case "modifier-v2":
      case "raise-resistance":
      case "lower-resistance":
      case "raise-status-resistance":
        break;
      case "other-effect":
        switch (cons.otherEffect) {
          case "add-room-effect":
            this.globalOtherEffects.push( {...cons});
            break;
          case "teach-power":
            if (!effect) {break;}
            effect.otherEffects.push( {
              ...cons
            });
            break;
          case "grant-persona":
          case "flip-buffs":
            if (!effect) {break;}
            effect.otherEffects.push( {
              ...cons,
            });
            break;
          case "swap-teammate-in-combat":
            this.globalOtherEffects.push({...cons});
            break;
          case "add-talent-to-list":
          case "add-power-to-list":
          case "add-creature-tag":
          case "search-twice":
          case "ignore-surprise":
            return;
          default:
            cons satisfies never;
        }
        break;
      case "set-flag": {
        if (!effect || !target || target == "global" || !target.isValidCombatant()) {break;}
        this.addEffect_setFlag(cons,effect, target, situation );
        break;
      }
      case "inspiration-cost": {
        if (!effect) {break;}
        const socialTarget = getSocialLinkTarget(cons.socialLinkIdOrTarot, situation, undefined);
        if (!socialTarget) {break;}
        effect.otherEffects.push( {
          ...cons,
          linkId: socialTarget.id,
        });
        break;
      }
      case "display-msg": {
        const msg = this.processMessage(cons.msg, situation);
        if (effect && !cons.newChatMsg) {
          effect.otherEffects.push( {
            ...cons,
            newChatMsg: false,
            msg,
          });
        } else {
          this.globalOtherEffects.push({
            ...cons,
            newChatMsg: true,
            msg,
          });
        }
        break;
      }
      case "use-power": {
        if (!effect) {break;}
        if (!cons.owner) {
          PersonaError.softFail("No actor owner for usepower ability");
          break;
        }
        effect.otherEffects.push( {
          ...cons,
        });
        break;
      }
      case "social-card-action": {
        //must be executed playerside as event execution is a player thing
        if ("amount" in cons) {
          const sourced=  ConsequenceAmountResolver.extractSourcedFromField(cons, "amount");
          const amount = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situation) ?? 1;
          if ("socialLinkIdOrTarot" in cons) {
            const socialTarget = getSocialLinkTarget(cons.socialLinkIdOrTarot, situation, undefined);
            if (!socialTarget)  {
              PersonaError.softFail(`Couldn't resolve social target $cons.socialLinkIdOrTarot}`, cons);
              break;
            }
            this.addLocalEffect( effect, {
              __localEffect: true,
              ...cons,
              amount,
              linkId: socialTarget.id,
            });
          } else {
            this.addLocalEffect( effect, {
              __localEffect: true,
              ...cons,
              amount,
            });
          }
        } else {
          this.addLocalEffect( effect, {
            __localEffect : true,
            ...cons
          });
        }
        break;
      }
      case "dungeon-action":
        this.globalOtherEffects.push( {
          ...cons
        });
        break;
      case "alter-mp": {
        if (!effect) {break;}
        const amount = this.resolveConsequenceAmount(cons, situation, "amount");
        effect.otherEffects.push( {
          ...cons,
          amount,
        });
        break;
      }
      case "combat-effect":
        if (!effect || !target || target == "global" || !target.isValidCombatant()) {break;}
        this.addEffect_combatEffect(cons, effect, target, situation);
        break;
      case "alter-fatigue-lvl":
        if (!effect) {break;}
        effect.otherEffects.push(cons);
        break;
      case "alter-variable": {
        const alterVarCons = {
          ...cons,
          situation: situation,
        };
        if (alterVarCons.varType == "social-temp") {
          this.addResult_LocalVariable(alterVarCons, situation);
          break;
        }
        if ("value" in alterVarCons) {
          const value = this.resolveConsequenceAmount(alterVarCons, situation, "value");
          if (effect) {
            effect.otherEffects.push({
              ...alterVarCons,
              value,
            });
          } else {
            this.globalOtherEffects.push({
              ... alterVarCons,
              value,
            });
          }
        } else {
          if (target) {
            effect?.otherEffects.push(alterVarCons);
          } else {
            this.globalOtherEffects.push(alterVarCons);
          }
        }
        break;
      }
      case "perma-buff":
        if (!effect) {break;}
        effect.otherEffects.push(cons);
        break;
      case"gain-levels":
        if (!effect) {break;}
        effect.otherEffects.push(cons);
        break;
      case "inventory-action": {
        if (!effect) {
          PersonaError.softFail(`No Target to apply Effect to ${cons.invAction}`);
          break;
        }
        this.addEffect_inventoryAction( cons, effect, situation);
        break;
      }
      case "trigger-event-cons":
        this.globalOtherEffects.push(cons);
        break;
      case "sfx":
        this.addEffect_sfx(cons, effect, situation);
        break;
      default: {
        cons satisfies never;
        throw new Error("Should be unreachable");
      }
    }
    if (!effect) {return;}
    if (atkResult == null) {
      CombatResult.mergeChanges(this.costs, [effect]);
      return;
    }
    if (!this.attacks.has(atkResult)) {
      this.attacks.set(atkResult, []);
    }
    const effects = this.attacks.get(atkResult)!;
    if (this.changeIsEmpty(effect)) {return;}
    CombatResult.mergeChanges(effects, [effect]);
  }

  private addEffect_setFlag( cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "set-flag"}, effect: ActorChange<ValidAttackers>, target: ValidAttackers, situation: Readonly<Situation>) {
    try {
      if (cons.flagState) {
        const duration = convertConsToStatusDuration(cons, target, situation);
        if (cons.applyEmbedded) {
          const parent = ConsequenceC.getParentBySourced(cons);
          if (!parent) {
            PersonaError.softFail("Can't find parent of consequence to get embedded effects");
            Debug(cons);
            return;
          }
          const embeddedEffects = parent.getEmbeddedEffects() ?? [];
          const mapped = embeddedEffects.map (x=> x.toJSON());
          effect.otherEffects.push( {
            ...cons,
            embeddedEffects: mapped,
            duration,
          });
          if (embeddedEffects.length ==0) {
            PersonaError.softFail("Couldn't find any valid embedded effects");
          } else {
            console.log(`${embeddedEffects.length} Embedded Pushed`);
          }
          return;
        }
        effect.otherEffects.push( {
          ...cons,
          embeddedEffects: [],
          duration,
        });
      } else {
        effect.otherEffects.push( {
          ...cons,
          embeddedEffects: [],
        });
      }
    } catch (e) {
      PersonaError.softFail(`Problem converting set Flag duration: ${cons?.flagId ?? "unknown Flag Id" }`, e);
    }
  }

  private addEffect_sfx( cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "sfx"}, effect: U<ActorChange<ValidAttackers>>, _situation: Readonly<Situation>) {
    switch (cons.sfxType) {
      case"play-sound":
        this.globalOtherEffects.push(cons);
        break;
      case "play-animation":
        if (!effect) {
          PersonaError.softFail("No effect for play-animation");
          break;
        }
        effect.otherEffects.push(cons);
        break;
      case "floating-text":
        if (!effect) {
          PersonaError.softFail("No effect for play-animation");
          break;
        }
        effect.otherEffects.push(cons);
        break;
      default:
        cons satisfies never;
        PersonaError.softFail(`Unrecognized sfxType ${(cons as GenericObject)?.sfxType as string}`);
    }
  }

  private addLocalEffect(effect: U<ActorChange<ValidAttackers>> , localEffect: Sourced<LocalEffect>) {
    if (effect) { 
      effect.localEffects.push(localEffect);
    } else {
      this.globalLocalEffects.push(localEffect);
    }
  }

  private addEffect_inventoryAction( cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "inventory-action"}, effect: ActorChange<ValidAttackers>, situation: Readonly<Situation>) {
    switch (cons.invAction) {
      case "harvest-crops":
        effect.otherEffects.push(cons);
        return;
      // case "steal-food":
      //   effect.otherEffects.push(cons);
      //   return;
      case "plant-crops":{
        const amount = this.resolveConsequenceAmount(cons, situation);
        const sourced2=  ConsequenceAmountResolver.extractSourcedFromField(cons, "daysToGrow");
        const daysToGrow = ConsequenceAmountResolver.resolveConsequenceAmount(sourced2, situation) ?? 0;
        effect.otherEffects.push({
          ...cons, amount, daysToGrow
        });
        return;
      }
    }
    const amount = this.resolveConsequenceAmount(cons, situation);
    if (cons.invAction == "add-card-item") {
      const treasureItem = "cardEventItem" in situation ? situation.cardEventItem : undefined;
      if (!treasureItem) {return;}
      effect.otherEffects.push( {
        ...cons,
        amount,
        treasureItem,
      } satisfies OtherEffect);
      return;
    }
    if (cons.invAction != "add-treasure") {
      const resolvedCons = {
        ...cons,
        amount,
      };
      effect.otherEffects.push( resolvedCons);
    } else {
      const sourced2=  ConsequenceAmountResolver.extractSourcedFromField(cons, "treasureLevel");
      const treasureLevel = ConsequenceAmountResolver.resolveConsequenceAmount(sourced2, situation) ?? 0;
      const resolvedCons = {
        ...cons,
        amount,
        treasureLevel,
      };
      effect.otherEffects.push( resolvedCons);
    }
  }

	resolveConsequenceAmount<T extends Sourced<object> & {[K in S]: ConsequenceAmount}, S extends string = "amount">(cons: T, situation: Situation, field: S | "amount" = "amount") {
		const sourced = ConsequenceAmountResolver.extractSourcedFromField(cons, field as S);
		const amount = ConsequenceAmountResolver.resolveConsequenceAmount(sourced, situation) ?? 1;
		return amount;
	}

	merge(...others: CombatResult[]) {
		for (const other of others) {
			this.escalationMod += other.escalationMod;
			CombatResult.mergeChanges( this.costs, other.costs);
			for (const [atkResult, changeArr] of other.attacks.entries()) {
				const myRes = this.attacks.get(atkResult);
				if (myRes) {
					CombatResult.mergeChanges(myRes, changeArr);
				} else {
					this.attacks.set(atkResult, changeArr);
				}
			}
			this.globalOtherEffects = this.globalOtherEffects.concat(other.globalOtherEffects);
      this.globalLocalEffects = this.globalLocalEffects.concat(other.globalLocalEffects);
      this.activationRoll = this.activationRoll && this.activationRoll > 0 ? this.activationRoll : other.activationRoll;
		}
	}

	static mergeChanges(mainEffects: ActorChange<ValidAttackers>[], newEffects: ActorChange<ValidAttackers>[]) {
		for (const newEffect of newEffects) {
			const entry = mainEffects.find( change => PersonaDB.accessorEq(change.actor, newEffect.actor));
			if (!entry) {
				mainEffects.push(newEffect);
			} else {
				const index = mainEffects.indexOf(entry);
				mainEffects[index] = CombatResult.combineChanges(entry, newEffect);
			}
		}
	}

	getOtherEffects(actor : ValidAttackers): OtherEffect[] {
		const acc = actor.accessor;
		return Array
			.from(this.attacks.values())
			.flat()
			.filter(x => PersonaDB.accessorEq(x.actor, acc) && x.otherEffects.length > 0)
			.flatMap( x=> x.otherEffects);
	}

  static getDamageTypeFromCons( cons: Sourced<NewDamageConsequence>, situation : Situation) : U<RealDamageType> {
		let damageType = cons.damageType;
    if (damageType == "source-dtype") {
      const dtype =  getSourceDType(cons, "source");
      if (dtype == null) {return undefined;}
      damageType = dtype;
    }
    if (damageType == "realSource-dtype") {
      const dtype = getSourceDType(cons, "realSource");
      if (dtype == null) {return undefined;}
      damageType = dtype;
    }
		if (damageType == "by-power") {
			if (!("usedPower" in situation) || !situation.usedPower) {
				PersonaError.softFail("Can't get situation => Used Power for determining damage type", situation);
				return undefined;
			}
			if (!("attacker" in situation) || !situation.attacker) {
				PersonaError.softFail("Can't get situation => attacker for determining damage type");
				return undefined;
			}
			const power = PersonaDB.findItem(situation.usedPower);
			if (power.isCardItem()) {
				PersonaError.softFail("Card Items can't do damage");
				return undefined;
			}
			const attacker = PersonaDB.findActor(situation.attacker);
			if (!attacker) {
				PersonaError.softFail("Can't get attacker");
				return undefined;
			}
			return power.getDamageType(attacker);
		}
    return damageType;
  }


	emptyCheck(debug = false) : CombatResult | undefined {
		if (debug) {
			Debug(this);
		}
		const attacks = Array.from(this.attacks.entries());
		if (this.escalationMod == 0 && this.costs.length == 0 && attacks.length ==0 && this.globalOtherEffects.length == 0) {return undefined;}
		return this;
	}

	async toMessage(...args: Parameters<FinalizedCombatResult["toMessage"]>) : ReturnType<FinalizedCombatResult["toMessage"]> {
		const finalized = this.finalize();
		return finalized.toMessage(...args);
	}

	async autoApplyResult(): ReturnType<FinalizedCombatResult["autoApplyResult"]> {
		const finalized = this.finalize();
		return await finalized.emptyCheck()?.autoApplyResult() ?? true;
	}

	/** combines other's data into initial*/
	static combineChanges (initial: ActorChange<ValidAttackers>, other: ActorChange<ValidAttackers>) : ActorChange<ValidAttackers> {
		return {
			actor: initial.actor,
			damage: this.combineDamage(initial.damage, other.damage),
			addStatus : initial.addStatus.concat(other.addStatus),
			removeStatus : initial.removeStatus.concat(other.removeStatus),
			otherEffects: initial.otherEffects.concat(other.otherEffects),
      localEffects: initial.localEffects.concat(other.localEffects),
		};
	}

	/** note this is a destructive merge, original will be changed */
	static combineDamage( original: ActorChange<ValidAttackers>["damage"], b: ActorChange<ValidAttackers>["damage"]) : ActorChange<ValidAttackers>["damage"] {
		const ret = {...original}; // copy this to prevent changes
		for (const k of Object.keys(ret)) {
			const key = k as keyof typeof ret;
			if (DAMAGETYPES[key] == undefined) {continue;}
			const bDamage = b[key];
			if (!bDamage) {continue;}
			const aDamage = ret[key]!;
			if (!bDamage.isMergeable(aDamage)) {
				PersonaError.softFail("Unmergable value, this shoudln't hapepn", original, b);
				// eslint-disable-next-line no-debugger
				debugger;
			}
			aDamage.merge(bDamage);
		}
		for (const k of Object.keys(b)) {
			const key = k as keyof typeof ret;
			if (DAMAGETYPES[key] == undefined) {continue;}
			const aDamage = ret[key];
			if (aDamage) {continue;} //already handled if its already in a;
			ret[key] = b[key];
		}
		return ret;
	}

  get power() : UsableAndCard | undefined {
    for (const atkResult of this.attacks.keys()) {
      if (atkResult.power) {
        try {
          return PersonaDB.findItem(atkResult.power);
        } catch {
          continue;
        }
      }
    }
    return undefined;
  }

  addEffect_combatEffect_addStatus(  cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "combat-effect", combatEffect:"addStatus"}, effect: ActorChange<ValidAttackers>, target: U<ValidAttackers>, situation: Readonly<Situation>) {
    if (!effect || !target) {return;}
    let status_damage : number | undefined = undefined;
    if ("attacker" in situation && "usedPower" in situation && situation.attacker && situation.usedPower &&  cons.statusName == "burn") {
      const power = PersonaDB.findItem(situation.usedPower);
      if (power.isCardItem()) {
        PersonaError.softFail("Cards shouldn't be here");
        return;
      }
      const attacker = PersonaDB.findActor(situation.attacker);
      status_damage = attacker
        ? power.damage.getBurnDamage(power, attacker.persona(), target.persona())
        : 0;
    }
    const id = cons.statusName;
    if (id != "bonus-action") {
      if (!target) {
        PersonaError.softFail(`No Target for ${id}`);
        return;
      }
      try {
        const duration = convertConsToStatusDuration(cons, target, situation);
        if (effect.addStatus.find( st => st.id == id && PersonaAE.durationLessThanOrEqualTo(duration, st.duration))) {
          return;
        }
        effect.addStatus.push({
          id,
          potency: Math.abs(status_damage ?? cons.potency ?? 1),
          duration,
        });
      } catch (e) {
        PersonaError.softFail(`Problem converting status Flag duration: ${cons.statusName ?? "unknown Status Id" }`, e);
      }
    }

  }

  private addResult_LocalVariable( cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> & {type: "alter-variable", varType: "social-temp"}, situation: Situation) {
    if (cons.operator == "set-range") {
      const localEffect : Sourced<LocalEffect> & {cardAction: "set-temporary-variable"} = {
        ...cons,
        __localEffect : true,
        type: "social-card-action",
        cardAction: "set-temporary-variable",
      };
      this.globalLocalEffects.push( localEffect);
    } else {
      const amount = this.resolveConsequenceAmount(cons, situation, "value");
      const localEffect : Sourced<LocalEffect> & {cardAction: "set-temporary-variable"} = {
        ...cons,
        __localEffect: true,
        type: "social-card-action",
        cardAction: "set-temporary-variable",
        variableId: cons.variableId,
        operator: cons.operator,
        value: amount,
      };
      this.globalLocalEffects.push(localEffect);
    }
  }

  private secondaryTargetChecks(situation: Situation, cons: Readonly<ConsequenceProcessed["consequences"][number]["cons"]> ) {
    if (checkSituationProp(situation, "target")) {
      return PersonaDB.findActor<ValidAttackers | SocialLink>(situation.target);
    }
    if (checkSituationProp(situation, "user")) {
      return PersonaDB.findActor<ValidAttackers | SocialLink>(situation.user);
    }
      if (PersonaSettings.debugMode()) {
        const msg = `Unexpected global target on consequence`;
        console.warn(msg);
        Debug(msg, cons);
      }
    return "global";
  }

  private processMessage(msg: string, situation: Situation) : string {
    //can print message as double braces {{ enclosing something from situation like user.hp}}
    const resolver = (txt: string) : string => {
      try {
        const peices = txt.split(".");
        if (peices.length ==0) {return "";}
        const first= peices.shift()!;
        const data = situation[first as keyof typeof situation] as unknown;
        if (typeof data != "object") {
          // eslint-disable-next-line @typescript-eslint/no-base-to-string
          return String(data);
        }
        let current : U<unknown>;
        if (PersonaDB.isActorAccessor(data)) {
          current = PersonaDB.findActor(data);
        }
        if (PersonaDB.isItemAccessor(data)) {
          current = PersonaDB.findItem(data);
        }
        if (PersonaDB.isTokenAccessor(data)) {
          current = PersonaDB.findToken(data);
        }
        if (PersonaDB.isAEAccessor(data)) {
          current = PersonaDB.findAE(data);
        }
        if (current == undefined) {return "ERROR";}
        while (peices.length) {
          const data = peices.shift()!;
          if (!current) {return "ERROR";}
          let  newElem = current[data as keyof typeof current] as unknown;
          if (typeof newElem == "function") {
            newElem= newElem.call(current);
          }
          current= newElem;
        }
        return String(current);
      } catch (e) {
        PersonaError.softFail(e as Error, msg, situation);
        return `ERROR: ${txt}`;
      }
    };
    try {
      return StringUtilities.replaceStr(msg, resolver);
    } catch (e) {
      PersonaError.softFail(e as Error, msg, situation);
      return `ERROR :${msg}`;
    }
  }

  private changeIsEmpty(change: ActorChange<ValidAttackers> ) : boolean {
    const arrays = ["addStatus", "removeStatus", "localEffects", "otherEffects"] as const;
    if (arrays.some( arr => change[arr].length > 0)) {
      return false;
    }
    if (Object.values(change.damage).length > 0) {
      return false;
    }
    return true;
  }

}

export interface ActorChange<T extends PersonaActor = PersonaActor> {
	actor: UniversalActorAccessor<T>;
	damage: Partial<Record<NonNullable<DamageCalculation["damageType"]>, DamageCalculation>>;
	addStatus: StatusEffect[],
	otherEffects: (Sourced<OtherEffect>)[],
	removeStatus: (Pick<StatusEffect, "id"> | {id: ActiveEffect["id"]})[],
  localEffects: Sourced<LocalEffect>[],
}

export type AttackResult = {
  result: keyof typeof ATTACK_RESULT,
  defenseValue?: number,
  hitWeakness?: boolean,
  hitResistance?: boolean,
  validAtkModifiers ?: string[],
  validDefModifiers ?: string[],
  target: N<UniversalTokenAccessor<PToken>>,
  attacker: N<UniversalTokenAccessor<PToken>>,
  power: UniversalItemAccessor<UsableAndCard>,
  situation: HasKey<SituationComponent.Roll, "resisted">,
  roll: ResolvedRollBundle | null ,
  ranges: CalculatedRange[];
  activationRoll?: number;
};

function convertConsToStatusDuration(cons: SourcedConsequence & ({type : "set-flag", flagState: true} | {type: "combat-effect", combatEffect:"addStatus"}) , _atkResultOrActor: AttackResult | ValidAttackers, situation : Situation) : StatusDuration {
  const getAnchorHolder = function (applyTo: typeof cons["durationApplyTo"]) {
    if (applyTo == undefined) {return undefined;}
    const actor = PersonaCombat.solveEffectiveTargetsForce(applyTo, situation, cons).at(0)?.accessor;
    if (actor) { return actor;}
    PersonaError.softFail(`Can't find actor for actorTurn property in Status, defaulting to user`);
    const actorTurn = "target" in situation
      ? situation.target
      : "triggeringCharacter" in situation
      ? situation.triggeringCharacter
      : "user" in situation
      ? situation.user
      : undefined;
    if (actorTurn) {return actorTurn;}
    PersonaError.softFail(`Can't find actor for actorTurn property in Status, defaulting to instant Status`);
    return undefined;
  };
  const dur = cons.statusDuration;
  const anchorHolder = cons.durationApplyTo
    ? getAnchorHolder(cons.durationApplyTo)
    : undefined;
  switch (dur) {
    case "X-rounds":
    case "X-days":
    case "3-rounds":
      return {
        dtype: dur,
        amount: cons.amount ?? 3,
        anchorHolder,
      };
    case "expedition":
    case "combat":
    case "permanent":
    case "instant":
      return {
        dtype: dur,
        anchorHolder,
      };
    case "save":
      return {
        dtype: "save",
        saveType: cons.saveType ?? "normal",
        anchorHolder,
      };
    case "save-easy":
    case "presave-easy":
      return {
        dtype: "save",
        saveType: "easy",
        anchorHolder,
      };
    case "save-normal":
    case "presave-normal":
      return {
        dtype: "save",
        saveType: "normal",
        anchorHolder,
      };
    case "save-hard":
    case "presave-hard":
      return {
        dtype: "save",
        saveType: "hard",
        anchorHolder,
      };
    case "UEoNT":
    case "USoNT":
    case "UEoT": {
      return {
        dtype: dur,
        anchorHolder,
      };
    }
    case "anchored":
      PersonaError.softFail("Anchored shouldn't happen here");
      return {
        dtype: "instant",
        anchorHolder: undefined,
      };
    case "X-exploration-turns":
      return {
        dtype: "X-exploration-turns",
        amount: cons.amount ?? 3,
        anchorHolder,
      };
    default:
      dur satisfies never;
  }
  PersonaError.softFail(`Invaliud Duration ${dur as string}`, cons);
  return {
    dtype: "instant",
    anchorHolder: undefined
  };

}

export type ResistResult =  {
	resist: boolean,
	absorb: boolean,
	block: boolean,
}

type Cons = ConsequenceProcessed["consequences"][number]["cons"]

