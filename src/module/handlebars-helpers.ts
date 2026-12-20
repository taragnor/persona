import { PersonaStat } from "../config/persona-stats.js"; import { MODIFIER_CATEGORIES, MODIFIERS_TABLE } from "../config/item-modifiers.js"; import { ConsequenceAmount, OtherEffect } from "../config/consequence-types.js";
import { DAMAGE_LEVELS } from "../config/damage-types.js";
import { DAMAGE_ICONS } from "../config/icons.js";
import { StatusEffectId } from "../config/status-effects.js";
import { ROLL_TAGS_AND_CARD_TAGS } from "../config/roll-tags.js";
import { CardRoll } from "../config/social-card-config.js";
import { Persona } from "./persona-class.js";
import { RESIST_STRENGTHS } from "../config/damage-types.js";
import { PersonaError } from "./persona-error.js";
import { FREQUENCY } from "../config/frequency.js";
import { CardEvent } from "../config/social-card-config.js";
import { ContainerTypes} from "./item/persona-item.js";
import { PersonaCombat, PersonaCombatant } from "./combat/persona-combat.js";
import { Helpers } from "./utility/helpers.js";
import { PersonaItem } from "./item/persona-item.js";
import { CREATURE_TAGS } from "../config/creature-tags.js";
import { PersonaSocial } from "./social/persona-social.js";
import { DamageType } from "../config/damage-types.js";
import { DAMAGETYPES } from "../config/damage-types.js";
import { localize } from "./persona.js";
import { AttackResult } from "./combat/combat-result.js";
import { SocialBenefit } from "./actor/persona-actor.js";
import { PersonaActor } from "./actor/persona-actor.js";
import { PersonaDB } from "./persona-db.js";
import { PToken } from "./combat/persona-combat.js";
import {Defense, DEFENSE_TYPES} from "../config/defense-types.js";
import {INSTANT_KILL_LEVELS} from "./combat/damage-calc.js";
import {PersonaEffectContainerBaseSheet} from "./item/sheets/effect-container.js";
import {HTMLTools} from "./utility/HTMLTools.js";
import {EnergyClassCalculator} from "./calculators/shadow-energy-cost-calculator.js";
import {LevelUpCalculator} from "../config/level-up-calculator.js";
import {PersonaSettings} from "../config/persona-settings.js";
import {POWER_TAGS} from "../config/power-tags.js";
import {FusionCombination, FusionTable} from "../config/fusion-table.js";
import {PCSheet} from "./actor/sheets/pc-sheet.js";
import {CombatEngine} from "./combat/combat-engine.js";
import {PersonaCompendium} from "./persona-compendium.js";
import {PROBABILITIES, PROBABILITIES_POWER_RARITY, ProbabilityRate} from "../config/probability.js";
import {CardData} from "./social/social-card-executor.js";
import {ConditionalEffectPrinter} from "./conditionalEffects/conditional-effect-printer.js";
import {PowerLearningSystem} from "./power-learning.js";
import {TARGETING} from "../config/effect-types.js";
import {PersonaAE} from "./persona-ae.js";
import {ConditionalEffectC} from "./conditionalEffects/conditional-effect-class.js";
import {testPreconditions} from "./conditionalEffects/preconditions.js";
import {ConditionalEffectManager} from "./conditionalEffects/conditional-effect-manager.js";
import {TreasureSystem} from "./exploration/treasure-system.js";
import {HypotheticalPersona} from "./pre-fusion-persona.js";
import {convertToPercentages} from "./utility/array-tools.js";
import {NumberTools} from "./utility/numberTools.js";
import {TagManager} from "./tag-manager.js";
import {CalculationV2} from "./utility/calculation-v2.js";
import {CombatPanel} from "./panels/combat-panel.js";
import {Metaverse} from "./metaverse.js";


export class PersonaHandleBarsHelpers {
  static init() {
    for (const [k, v] of Object.entries(PersonaHandleBarsHelpers.helpers)) {
      Handlebars.registerHelper(k, v);
    }
  }

  static helpers : Record<string, (...args: unknown[])=> unknown> = {
    "caps" : (str: string) => str?.toUpperCase?.() || str,

    "getMaxSlotsAt": (_actor: PersonaActor, _lvl:number) => {
      return 0;
    },

    "getCritResist": (persona: Persona) : number => {
      const situation = {user: persona.user.accessor, target:persona.user.accessor};
      const x= persona.getBonuses("critResist");
      return x.total(situation);
      // return persona.getBonuses("critResist").eval({user: persona.user.accessor, target:persona.user.accessor}).total;
    },

    "getDefense" : (actorOrPersona: ValidAttackers | Persona, defense: Defense): number => {
      const persona = (actorOrPersona instanceof PersonaActor) ? actorOrPersona.persona() : actorOrPersona;
      const acc = persona.user.accessor;
      return persona.getDefense(defense).eval({user: acc, target: acc}).total;
    },
    "getInit" : (persona: Persona) : number => {
      const situation = {user: persona.user.accessor};
      return persona.combatInit.eval(situation).total;
    },

    "getInitBreakdown": function (persona: Persona) : SafeString {
      const situation = {user: persona.user.accessor};
      const init= persona.combatInit.eval(situation).steps;
      return new Handlebars.SafeString( init.join("\n"));
    },

    "defenseBreakdown": function (persona: Persona, defense: Defense) :SafeString {
      const SS = new Handlebars.SafeString(persona.printableDefenseMods(defense)
        .map (x=> `${x}`.trim())
        .join("\n")
      );
      return SS;
    },

    "baseStatValue" : (persona: Persona, stat: PersonaStat) : number => {
      return persona.combatStats.getBaseStatValue(stat);
    },
    "statValue" : (persona: Persona, stat: PersonaStat) : number => {
      switch (stat) {
        case "str":
          return persona.combatStats.strength;
        case "mag":
          return persona.combatStats.magic;
        case "end":
          return persona.combatStats.endurance;
        case "luk":
          return persona.combatStats.luck;
        case "agi":
          return persona.combatStats.agility;
      }
    },

    "getCombatant" : function (id: PersonaCombatant["id"]) : PersonaCombat["combatant"] {
      const combat= PersonaCombat.combat;
      if (!combat) {
        PersonaError.softFail("combat is undefined, can't find combatant");
        return undefined;
      }
      const comb=  combat.combatants.get(id);
      if (!comb || !PersonaCombat.isPersonaCombatant(comb)) {return undefined;}
      return comb;
    },

    "getCombatantTokenNameByCombatantId": function (id: PersonaCombatant["id"]) {
      const combat= PersonaCombat.combat;
      if (!combat) {
        PersonaError.softFail("combat is undefined, can't find combatant");
        return undefined;
      }
      return combat.combatants.get(id)?.token.name;
    },

    "resolveTokenNameWithAccessor": function (acc: UniversalTokenAccessor<PToken>) {
      return PersonaDB.findToken(acc).name;
    },

    "statBoost": (persona: Persona, stat: PersonaStat) :number => {
      return persona.source.system.combat.personaStats.permanentStatsBonuses[stat] ?? 0;
    },

    "isGM" : () => {
      return game.user.isGM;
    },

    "isPC": (actor: PersonaActor) : boolean => {
      return actor.isPC();
    },

    "isRealPC" :(actor: PersonaActor) : boolean => {
      return actor.isRealPC();
    },

    "abs" : (x:string | number) => {
      return Math.abs(Number(x));
    },

    "isPCOrNPCAlly": function (actor: PersonaActor): boolean {
      return actor.isRealPC() || actor.isNPCAlly();

    },

    "isPCLike": function (actor: PersonaActor): boolean {
      return actor.isPCLike();
    },

    "canGainLevels": function (actor: PersonaActor) : boolean {
      if (!actor.isValidCombatant()) {return false;}
      return actor.isRealPC() || actor.isNPCAlly() || actor.isDMon() || (actor.isShadow() && actor.isPersona());
    },
    "isShadow" : (actor: PersonaActor | Persona) => {
      if (actor instanceof Persona) {
        actor = actor.user;
      }
      return actor.isShadow();
    },

    "isShadowOrNPCAlly" : (actor: PersonaActor) => {
      return actor.isShadow() || actor.isNPCAlly();
    },

    "arrIncludes": function (arr: string[], value: string): boolean {
      return arr.includes(value);
    },
    "strIncludes" : (testStr: string | undefined, substr: string) => {
      if (!testStr) {return false;}
      return testStr.includes(substr);
    },

    "getTalentLevel": (persona: Persona, talent: Talent) : string => {
      const numLevel = persona.getTalentLevel(talent);
      return game.i18n.localize(`persona.talentLevels.${numLevel}.name` as LocalizationString);
    },

    "meetsSLRequirement": ( owner: PC, focus: Focus) => {
      return owner.meetsSLRequirement(focus);
    },

    "meetsSLRequirementNPC": (benefit: SocialBenefit) => {
      if (game.user.isGM) {return true;}
      const pc= game.user.character as PersonaActor;
      if (!pc || pc.system.type != "pc") {return false;}
      return (pc as PC).meetsSLRequirement(benefit.focus);
    },

    // "getWeaponDR": function (persona: Persona) : number {
    //   const DR = (PersonaSettings.getDamageSystem() as MainDamageSystem)["armorDR"](persona);
    //   DR.setMinValue(-Infinity);
    //   return Math.abs(DR.eval().hpChange);
    // },
    // "WeaponDRBreakdown": function (persona: Persona) : string {
    //   const DR = (PersonaSettings.getDamageSystem() as OriginalDamageSystem).armorDR(persona);
    //   DR.setMinValue(-Infinity);
    //   return DR.eval().str.join("\n");
    // },
    // "MagicDRBreakdown": function (persona: Persona) : string {
    //   const DR = (PersonaSettings.getDamageSystem() as OriginalDamageSystem).magDR(persona);
    //   DR.setMinValue(-Infinity);
    //   return DR.eval().str.join("\n");
    // },

    "getTokenAccName" : (tokenAcc: UniversalTokenAccessor<PToken> | UniversalActorAccessor<PC | Shadow>) =>  {
      if ("actorId" in tokenAcc) {
        const token = PersonaDB.findToken(tokenAcc.token);
        return token?.name ?? PersonaDB.findActor(tokenAcc).name ?? "Unknown Token";
      }
      const token = PersonaDB.findToken(tokenAcc);
      return token.name;
    },


    'isOldFormValue': function (val: ConsequenceAmount) : boolean {
      return (typeof val == "number");
    },

    'canUseShortFormPower': (power: Power): boolean => {

      return power.isPassive() || power.isDefensive() || power.isSupport();
    },

    'canUsePower': (persona:Persona | ValidAttackers, power: Power) : boolean => {
      try {
        if (persona instanceof PersonaActor) {
          persona = persona.persona();
        }
        return persona.canUsePower(power, false);
      } catch (e) {
        Debug(persona);
        console.log(e);
        return false;
      }
    },

    'canUsePowerWithTargetCheck' : (persona:Persona | ValidAttackers, power: Power) => {
      try {
        if (persona instanceof PersonaActor) {
          persona = persona.persona();
        }
        if (!persona.canUsePower(power, false)) {return false;}
        if (Metaverse.getPhase() != "combat") {
          return true;
        }
        const combat = PersonaCombat.combat!;
        const combatant = combat.getCombatantsByActor(persona.user).at(0)!;
        if (!combatant || !PersonaCombat.isPersonaCombatant(combatant)) {throw new Error("Issue with Combatant");}
        const targets =  power.targeting().getValidTargetsFor(combatant);
        return targets.length > 0;
      } catch (e) {
        Debug(persona);
        console.log(e);
        return false;
      }

    },

    'cantUseReason': (persona:Persona | PersonaActor, power: Power) : SafeString => {
      try {
        if (persona instanceof PersonaActor) {
          persona= (persona as ValidAttackers).persona();
        }
        const reason =  persona.canUsePower_getIneligibilityReason(power);
        if (reason != null) {
          return new Handlebars.SafeString( reason);
        }
        const combat = Metaverse.getPhase() == "combat" ? PersonaCombat.combat! : null;
        if (!combat) {return new Handlebars.SafeString("Power is Usable");}
        const combatant = combat.getCombatantsByActor(persona.user).at(0)! as PersonaCombatant;
        if ( power.targeting().getValidTargetsFor(combatant).length == 0) {
          return new Handlebars.SafeString("No Valid targets");
        }
        return new Handlebars.SafeString("Power is Usable");
      } catch {
        // PersonaError.softFail(e as Error);
        return new Handlebars.SafeString("ERROR");
      }
    },

    'validTargetsFor': (power: Power, persona: Persona) => {
      try {
      if (!game.combat) {return "";}
      const comb = PersonaCombat.combat?.getCombatantsByActor(persona.user).at(0);
      if (!comb || !PersonaCombat.isPersonaCombatant(comb)) {return "Error Not in combat";}
      const targets=  power.targeting().getValidTargetsFor(comb);
        return targets.map( t=> t.name).join();
      } catch {return "ERROR";}
    },

    'canModifySearchChoice': (ownerId : User["id"]) => {
      const user = game.users.get(ownerId);
      if (game.user.isGM) {
        return true;
      }
      if (user && user.active) {
        return game.user == user;
      }
      return game.user.isGM;
    },


    'newlineConversion': function (txt: string) : SafeString {
      return new Handlebars.SafeString(txt?.replaceAll("\n", "<br>") ?? "ERROR");
    },

    'isHighestLinker': (_pc: PC, linkData:SocialLinkData ) => {
      if (!linkData) {return false;}
      const highest = linkData.actor.social.highestLinker();
      return highest.linkLevel == linkData.linkLevel;
    },

    'eqAny': function (testCase: string, ...rest: string[]) : boolean {
      return rest.some( str => str == testCase);
    },

    'neAll': function (testCase: string, ...rest: string[]) : boolean {
      return rest.every( str => str != testCase);
    },

    "strcat": function (...args: (string | number)[]) : string{
      let str = "";
      for (const arg of args)  {
        switch (typeof arg) {
          case "string":
          case "number":
            str += String(arg);
            break;
          default:
            break;
        }
      }
      return str;
    },

    "getEffectFlagName" : function (acc: UniversalActorAccessor<PC | Shadow>, flagEffect: OtherEffect & {type: "set-flag"}): string {
      if (acc  == undefined) {return "ERROR (undefined)";}
      const actor = PersonaDB.findActor(acc);
      const flag = actor.getEffectFlag(flagEffect.flagId);
      if (flag) {
        return flag?.flagName || flagEffect?.flagId || flag.flagId || "Unknown Flag";
      }
      return ("flagName" in flagEffect && flagEffect.flagName.length > 0 ? flagEffect?.flagName :  flagEffect?.flagId) || "Unknown Flag";
    },

    "isNonstandardPic": function (imgPath:string) : boolean {
      if (imgPath.startsWith("icons")) {
        return false;
      }
      return true;
    },

    "trim" : function (str: string) {
      if (typeof str == "string")
      {return str.trim();}
      else {return str;}
    },

    "choiceMeetsConditions": function(_cardData: CardData, choice: SocialCard["system"]["events"][number]["choices"][number]) : boolean {
      return PersonaSocial.currentSocialCardExecutor?.handler?.choiceMeetsConditions(choice) ?? false;

    },
    "meetsConditions" : function (cardData: CardData, conditions: SourcedPrecondition[]) : boolean {
      return testPreconditions(conditions ?? [], cardData.situation, {
        "_id": -1,
        "creationId": -1,
        "owner": undefined,
        "source": undefined,
        "realSource": undefined,
      });
    },

    "isActivitySelectable": function (pc: PC, activity: Activity): boolean {
      return PersonaSocial.isActivitySelectable(activity, pc);
    },

    "getActivityProgress": function( actor: PersonaActor, activity: Activity): number {
      if (actor.system.type == "pc") {
        const act = actor.system.activities.find(act=> act.linkId  == activity.id);
        if (act) {
          return act.currentProgress;
        }
      }
      return 0;
    },
    "getActivityStrikes": function (actor: PersonaActor, activity: Activity) : number {
      if (actor.system.type == "pc") {
        const act = actor.system.activities.find(act=> act.linkId  == activity.id);
        if (act) {
          return act.strikes;
        }
      }
      return 0;
    },

    "prettyAtkResult": function (result: AttackResult) : string {
      switch (result.result) {
        case "crit": {
          const str = "CRITICAL";
          if (result.hitResistance)
          {return str  + " (RESIST)";}
          if (result.hitWeakness)
          {return str + " (WEAK)";}
          return str;
        }
        case "hit":
          if (result.hitResistance)
          {return "RESIST";}
          if (result.hitWeakness)
          {return "WEAK";}
          return result.result;
        case "miss":
          return "MISS";
        case "reflect":
          return "REFLECT";
        case "block":
          return "BLOCK";
        case "absorb":
          return "ABSORB";
        case "fumble":
          return "FUMBLE";
        case "evade":
          return "EVADED";
        default:
          result.result satisfies never;
          return "ERROR";
      }
    },

    "multicheck": function (name: string, list: Record<string, string>, options: {hash: {localize: boolean, checked: (Record<string, boolean> | string | undefined), selectorsOnly?: boolean}}) : SafeString {
      try {
        if (list  == undefined) {
          return new Handlebars.SafeString("MULTICHECK ERROR (UNDEF LIST)");
        }
        let checkedTable = options?.hash?.checked;
        if (typeof checkedTable == "string") {
          const newobj= {} as Record<string, boolean>;
          if (checkedTable.length >0) {
            newobj[checkedTable] = true;
          }
          checkedTable = newobj;
        }
        if (checkedTable == undefined) {
          checkedTable = {};
        }
        let html = "";
        html += `<div class="multi-check" data-name="${name}">`;
        const hash = options?.hash ?? undefined;
        const selected= Object.entries(checkedTable ?? {})
          .filter (([_k,v]) => v == true)
          .map( ([k, _v])=> list[k] ? list[k] : k)
          .map( k => hash?.localize ? localize(k as LocalizationString) : k )
          .join (", ");
        if (!hash.selectorsOnly) {
          html += `<span class="selected micro-text"> ${selected.length ? selected : "NONE SELECTED"} </span>`;
        }
        const hideSelectors = selected.length && ConditionalEffectManager.lastClick != name && !hash.selectorsOnly;
        html+= `<div class="MC-selectors ${hideSelectors ? 'hidden': ''}">`;
        for (const [key, val] of Object.entries(list)) {
          const valName = hash?.localize ? localize(val as LocalizationString) : val;
          html += `<span class="small-box">`;
          html += `<label class="micro-text">  ${valName} </label>`;
          let checked = false;
          checked = checkedTable[key] ?? false;
          html += `<input type="checkbox" name="${name}.${key}" ${ (checked) ? 'checked' : ""} >`;
          html += `</span>`;
        }
        html+= `</div>`;
        html += `</div>`;
        return new Handlebars.SafeString(html);
      } catch (e) {
        PersonaError.softFail(e as Error, name, list, options);
        return new Handlebars.SafeString("MULTICHECK ERROR");
      }
    },

    "inCombat": function() : boolean {
      if (!game.combat) {return false;}
      return (game.combat.combatants.contents.some( x=> (x?.actor as PersonaActor)?.isShadow()));
    },

    "inventoryLocked": function() : boolean {
      if (game.user.isGM) {return false;}
      if (!game.combat) {return false;}
      return (!(game.combat as PersonaCombat).isSocial);
    },

    "signed" : function(num: string | number) : SafeString {
      num = Number(num);
      if (num >=0) {return new Handlebars.SafeString(`+${num}`);}
      else {return new Handlebars.SafeString(`${num}`);}
    },

    "localizeDamageType": function (dtype:DamageType ) : string {
      return game.i18n.localize(DAMAGETYPES[dtype]);
    },
    "getProp": function (object: object, path: string) : unknown {
      while (path.endsWith(".")) {
        path = path.slice(0, -1);
      }
      try {
        return foundry.utils.getProperty(object, path);
      }
      catch (e) {
        console.trace();
        console.error(e);
        Debug(object);
        console.log(`Error on path ${path}`);
      }
    },
    "powerStuff" : function () : object {
      return PersonaEffectContainerBaseSheet.powerStuff;
    },

    "printEffects": function(effects: ConditionalEffectC[]) : SafeString {
      return new Handlebars.SafeString(ConditionalEffectPrinter.printEffects(effects)
        .map( x=> `<div class="printed-effect"> ${x} </div>`)
        .join("<br>")
      );
    },

    "printConditionals": function (cond: Precondition[]) {
      if (!cond || !Array.isArray(cond)) {return "ERROR";}
      const str= ConditionalEffectPrinter.printConditions(cond);
      return new Handlebars.SafeString( `<div class="printed-conditional">${str}</div>`
      );
    },

    "printConsequences": function (cons: ConditionalEffectC["consequences"]) {
      if (!cons || !Array.isArray(cons)) {return "ERROR";}
      const str= ConditionalEffectPrinter.printConsequences(cons);
      return new Handlebars.SafeString( `<div class="printed-consequence">${str}</div>`
      );
    },

    "canForgeSocialLink": function (pc: PC, target: SocialLink) : boolean {
      if (pc.system.type != "pc") {return false;}
      return PersonaSocial.meetsConditionsToStartLink(pc, target);
    },

    "getItemTagList": function (item: Usable | InvItem | Weapon) : SafeString {
      const list = item.tagList(null);
      return new Handlebars.SafeString(
        list.map( i => {
          if (i instanceof PersonaItem) {
            return `<span class="tag" title="${i.system.description ?? ''}">
              ${i.displayedName.toString()}
</span>`;
          }
          const tagSearch = POWER_TAGS[i as keyof typeof POWER_TAGS];
          if (tagSearch) {
            return localize(tagSearch);
          }
          return i;
        })
        .join(", ")
      );
    },

    "tagTooltip" : function (item: Tag["id"]): SafeString {
      const tag = PersonaDB.allTags().get(item) ?? PersonaDB.allTagLinks().get(item) ?? "";
      if (typeof tag == "string") {return new Handlebars.SafeString("");}
      return tag.descriptionHTML;
    },

    "getCreatureTagList": function (actorOrItem: PersonaActor | PersonaItem) : {displayedNameHTML: SafeString}[] {
      if (actorOrItem instanceof PersonaActor) {
        const actor= actorOrItem;
        const ret =  actor.tagList.map(tag=> {
          if (tag instanceof PersonaItem) {
            return tag;
          }
          return {
            displayedNameHTML : new Handlebars.SafeString(localize(CREATURE_TAGS[tag]))
          };
        });
        return ret;
      }
      if (actorOrItem instanceof PersonaItem) {
        const item= actorOrItem;
        const ret =  item.tagList(null).map(tag=>
          {
            if (tag instanceof PersonaItem) {
              return tag;
              // return tag.displayedNameHTML;
            }
            return null;
          })
            .filter (x=> x != null);
        return ret;
      }
      PersonaError.softFail("Invalid object passsed to getCreatureTagList handlebars helper");
      return [];
    },
    "hasTag": function (source: PersonaActor | PersonaItem, ...tagNames: unknown[]) : boolean {
      return tagNames.some( tagName => {
        if (typeof tagName != "string") {return false;}
        switch (true) {
          case source instanceof PersonaActor :{
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return source.tags.hasTag(tagName as any);
          }
          case source instanceof PersonaItem: {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
            return (source as Usable).hasTag(tagName as any, null);
          }
          default:
            return false;
        }
      });
    },

    "getEventTagList": function (event: SocialCard["system"]["events"][number]) {
      const tags= event.eventTags.map(tag => localize(ROLL_TAGS_AND_CARD_TAGS[tag]));
      return tags.join(", ");
    },

    "eq-m": function<T> (comparisonOne:T, ...compArr: T[]) {
      return compArr.some(x=> x == comparisonOne);
    },

    "neq-m": function<T> (comparisonOne:T, ...compArr: T[]) {
      return compArr.every(x=> x != comparisonOne);
    },

    "replace": function(originalString: string = "ERROR", replacementSet: Record<string, string> = {}): string {
      return Helpers.replaceAll(originalString, replacementSet);
    },

    "isPowerIllegal":  function (persona: Persona, power: Power): boolean {
      return power.system.slot > persona.highestPowerSlotUsable();
    },

    "isPowerOnCooldown":  function (persona: Persona, power: Power): boolean {
      return persona.isPowerOnCooldown(power);
    },

    "canUseTalents": function (actor: PersonaActor) : boolean {
      return actor.isValidCombatant();
    },

    "canUseCustomFocii": function (actor: PersonaActor) : boolean {
      return actor.isValidCombatant();
      // switch (actor.system.type) {
      //   case "tarot":
      //   case "pc":
      //   case "npc":
      //     return false;
      //   case "npcAlly":
      //   case "shadow":
      //     return true;
      //   default:
      //     actor.system satisfies never;
      //     return false;
      // }
    },

    "hasMP": function (actor: PersonaActor) : boolean {
      switch (actor.system.type) {
        case "pc":
        case "npcAlly":
          return true;
        case "shadow":
        case "npc":
        case"tarot":
          return false;
        default: actor.system satisfies never;
          return false;
      }
    },

    "eventIsSpecialOnly": function (ev: CardEvent) : boolean {
      const { placement} = ev;
      return Object.entries(placement)
        .filter( ([_k, v]) => v == true)
        .every( ([k, _v])=> k == "special");
    },

    "getEventType": function (ev: CardEvent) : string {
      const {frequency, placement} = ev;
      const frequencyStr = FREQUENCY[frequency as keyof typeof FREQUENCY];
      const placementStr = Object.entries(placement)
        .flatMap ( ([k,v]) => v == true ? [k] : [])
        .join(", ");
      return `${frequencyStr} -- ${placementStr}`;
    },

    "isItemUsable": function (item: PersonaItem) : boolean {
      return item.isTrulyUsable() && !item.isMinorActionItem();
    },
    "hpCost": function (item: Power) : number {
      return item.hpCostPercentage(null).total;
    },

    "getAttackBonus": function (attacker: Persona, power: Usable, target ?: Persona) : number {
      target = target instanceof Persona ? target : attacker;
      const situation : Situation = {
        attacker: attacker.user.accessor,
        user: attacker.user.accessor,
        usedPower: power.accessor,
        target: target ? target.user.accessor : undefined,
      };
      const engine = new CombatEngine();
      return engine.getAttackBonus(attacker, power, target).eval(situation).total;
    },

    "powerCostString": function (power: Power, persona: Persona, options: {hash?: {pretty?: boolean}} )  : SafeString {
      try {
        const costString = power.costString1(persona, {
          nestedList: options?.hash?.pretty ?? false
        });
        if (costString.length == 0) {
          return new Handlebars.SafeString("");
        }
        return new Handlebars.SafeString(`${costString}`);
      } catch {return new Handlebars.SafeString("ERROR");}
    },

    "isExotic" : function (power: Power) : boolean {
      return power.isExotic();
    },

    "simplePowerCost": function (power: Power) : SafeString {
      let ret = power.customCost ? "*" : "";
      if (power.isWeaponSkill()) {
        const hpCost = power.hpCostPercentage(null);
        ret+= `${CalculationV2.printEvaluatedHTML(hpCost)}% HP`;
      }
      if (power.isMagicSkill()) {
        const mpCost = power.mpCost(null);
        ret+= `${CalculationV2.printEvaluatedHTML(mpCost)} MP`;
      }
      return new Handlebars.SafeString(ret);
    },

    "localizeDamageLevel": function (pwr: Power) : SafeString {
      const dlevel = pwr.system.damageLevel;
      const lvlLocString = DAMAGE_LEVELS[dlevel];
      const localized = localize(lvlLocString);
      if (localized) {
        return new Handlebars.SafeString(localized);
      }
      return new Handlebars.SafeString("");
    },

    "costString": function () {
      return "ERROR";
    },

    "localizeKillLevel": function (pwr: Power) : SafeString {
      const dlevel = pwr.system.instantKillChance;
      const lvlLocString = INSTANT_KILL_LEVELS[dlevel];
      const localized = localize(lvlLocString);
      if (localized) {
        return new Handlebars.SafeString(localized);
      }
      return new Handlebars.SafeString("");
    },

    "localizeRarity": function (rarityVal : keyof ProbabilityRate) : string {
      return localize(PROBABILITIES_POWER_RARITY[rarityVal]);
    },
    "localizeAilmentLevel": function (pwr: Power) : SafeString {
      const dlevel = pwr.system.ailmentChance;
      const lvlLocString = INSTANT_KILL_LEVELS[dlevel];
      const localized = localize(lvlLocString);
      if (localized) {
        return new Handlebars.SafeString(localized);
      }
      return new Handlebars.SafeString("");
    },

    "ternIf": function (cond: boolean, r1: unknown, r2: unknown) {
      if (r1 == undefined) {
        PersonaError.softFail(`Ternif result 1 is undefined`);
      }
      if (r2 == undefined) {
        PersonaError.softFail(`Ternif result 2 is undefined`);
      }
      return cond ? r1: r2;
    },

    "getDamageType" : function (actor: ValidAttackers, power: Usable) {
      return power.getDamageType(actor);

    },

    "getPowerTagsL": function (actor: U<ValidAttackers>, power: Usable) {
      return power.tagListLocalized(actor ?? null);
    },

    "persona": function (actor: ValidAttackers | PersonaCombatant | PToken) : Persona {
      if (actor instanceof TokenDocument) {
        actor = actor.actor;
      }
      if (actor instanceof Combatant) {
        actor = actor.actor;
      }
      return actor.persona();
    },

    "getPowerTargetsL": function (power: Usable) : string {
      return localize(TARGETING[power.targets()]);
    },

    "elemResist": function (actorOrPersona: ValidAttackers | Persona, resistType: Exclude<DamageType, "by-power">) : string {
      const persona = (actorOrPersona instanceof PersonaActor) ? actorOrPersona.persona() : actorOrPersona;
      const resist= persona.elemResist(resistType);
      return game.i18n.localize(RESIST_STRENGTHS[resist]);
    },

    "scanLevel": function (persona: Persona) : number {
      if (persona && persona instanceof Persona) {
        return persona?.effectiveScanLevel ?? 0;
      }
      return 0;
    },

    "roomModifiers": function () : readonly UniversalModifier[] {
      return Metaverse.activeRoomModifiers();
      // const combat = PersonaCombat.combat;
      // return combat ? combat.getRoomEffects() : [];
    },

    "scanLevelgte": function (persona: Persona | ValidAttackers, val: number) : boolean {
      if (persona instanceof PersonaActor) {
        persona = persona.persona();
      }
      if (game.user.isGM) {return true;}
      return (persona?.effectiveScanLevel ?? 0) >= val;
    },

    "getTreasureRarityByCategory" : function (treasure: TreasureItem, category: keyof TreasureItem["system"]["treasure"]) : string {
      const x=  treasure.system.treasure[category];
      return localize(PROBABILITIES[x.rarity]);
    },

    "getTrueTreasurePercent" : function (treasure: TreasureItem, category: keyof TreasureItem["system"]["treasure"],  totalProbability: number) {
      const weight = TreasureSystem.generateWeight(treasure, category, false, null) / totalProbability;
      return Math.round(weight * 1000) / 10;
    },

    "getTreasureLevelRangeByCategory" : function (treasure: TreasureItem, category: keyof TreasureItem["system"]["treasure"]) : string {
      const x =  treasure.system.treasure[category];
      return `${x.minLevel} - ${x.maxLevel}`;
    },

    "getItemSubtype": function (treasure: TreasureItem) : string {
      switch (treasure.system.type) {
        case "weapon":
          return "Weapon";
        case "item":
          switch (treasure.system.slot) {
            case "key-item":
              return "key";
            case "body":
              return "outfit";
            case "accessory":
              return "accessory";
            case "weapon_crystal":
              return "Weapon Attachment";
            case "crafting":
              return "Crafting";
            case "none":
              return "None";
            default:
              treasure.system.slot satisfies never;
              return "???";
          }
        case "consumable":
          return "Consumable";
        case "skillCard":
          return "Skill Card";
        default:
          treasure.system satisfies never;
          return "????";
      }
    },


    "usingBasePersona": function (actor: ValidAttackers) : boolean {
      try {
        return actor.personas.isUsingBasePersona();
      } catch (e) {
        PersonaError.softFail(e);
        return false;
      }
    },

    "canSideboardPowers": function (persona: Persona): boolean {
      return persona.user.isPC() && persona.user.isOwner &&  persona.isBasePersona;
    },

    "canDeletePowers": function (persona: Persona, power?: Power): boolean {
      try {
        return persona.canDeletePower(power);
        // const base= persona.user.isOwner && persona.source.isOwner && !persona.isHypothetical;
        // if (!power || !(power instanceof PersonaItem)) {return base;}
        // if (persona.bonusPowers.includes(power)) {return false;}
        // return true;
      } catch (e) {
        PersonaError.softFail("Error on canDeletePowers", e);
        Debug(persona, power);
        return false;
      }
    },

    "getRollTags": function (cardRoll: CardRoll): string {
      const localization= (PersonaSocial.currentSocialCardExecutor?.handler?.getCardRollTags(cardRoll) ?? [])
        .map (t => typeof t == "string" ? localize(ROLL_TAGS_AND_CARD_TAGS[t]) : t.name);
      return localization
        .join(", ");
    },

    "isTrueOwner": function (actor: PersonaActor): boolean {
      return actor.isTrueOwner;

    },

    "favoredIncrementalTypes": function (actor: ValidAttackers): Record<string, string> {
      const keys = Object.keys(actor.system.combat.classData.incremental);
      return	Object.fromEntries(
        ["", ...keys].map( x=> [x, x])
      );
    },

    "displayDamageIcon": function (damageType: DamageType): SafeString {
      const filepath = DAMAGE_ICONS[damageType];
      const locName = localize(DAMAGETYPES[damageType]);
      if (!locName || !filepath) {return new Handlebars.SafeString("");}
      return new Handlebars.SafeString(`<img class="damage-icon" src='${filepath}' title='${locName}'>`);
    },

    "displayIcon": function (item :Power | Carryable, user: Persona | ValidAttackers) : SafeString {
      const filepath =  item.getIconPath(user);
      if (!filepath) {return new Handlebars.SafeString("");}
      return new Handlebars.SafeString(`<img class="item-icon" src='${filepath}' title='${item.displayedName.toString()}'>`);

    },
    "displayStatusIcon": function (statusId: StatusEffectId) : SafeString {
      const status = Object.values(CONFIG.statusEffects).find( x=> x.id == statusId);
      if (status) {
        const locName = localize(status.name as LocalizationString);
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        const icon = status.img ?? status.icon;
        return new Handlebars.SafeString(`
    <img class="status-icon" src='${icon}' title='${locName}'>`);
      }
      return new Handlebars.SafeString("broken status");
    },

    "displayPowerIcon": function (power: Usable, user: ValidAttackers | Persona) : SafeString {
      const str =  power.getDisplayedIcon(user);
      if (!str) { return new Handlebars.SafeString("");}
      return str;
    },

    "getConditionalType": function (ce: ConditionalEffect) : string{
      let item : PersonaItem | undefined;
      let someObj : object = ce;
      while (someObj && "parent" in someObj) {
        if (someObj instanceof PersonaItem) {
          item = someObj;
          break;
        }
        if (typeof someObj["parent"] == "object") {
          someObj = someObj["parent"] as object;
        }
      }
      return ConditionalEffectC.getConditionalType(ce, item as ContainerTypes);
    },

    "hasPersona": function (actor: PersonaActor) : boolean {
      if (actor.isRealPC() || actor.isNPCAlly()) {return true;}
      if (actor.isShadow())  {
        return actor.persona().source != actor;
      }
      return false;
    },

    "cutEndOfString": function (str: string) : string{
      return str.substring(0, str.length-1);
    },

    "defVal": function <T extends string | number>(thing:T, defaultV: T) {
      if (thing != undefined) {return thing;}
      return defaultV;
    },

    "canRaiseStat": function (persona: Persona, stat: PersonaStat) : boolean {
      if (persona.unspentStatPoints <= 0) {return false;}
      return persona.combatStats.canRaiseStat(stat);
    },

    "resistStr": function (persona: Persona) {
      return persona.printableResistanceString;
    },

    "hpBreakdown": function (persona: Persona) {
      return new Handlebars.SafeString(
        persona.combatStats.mhpCalculation().steps.join("\n")
      );
    },

    "personasThatKnow" : function (power: Power) : string {
      const personas= PowerLearningSystem.PersonasThatKnowPower(power);
      const tooltip = personas.map( x=> x.name).join(", ");
      return `<span title='${tooltip}'> ${personas.length} </title>`;
    },

    "mpBreakdown": function (persona: Persona) {
      return new Handlebars.SafeString(
        persona.combatStats.mmpCalculation().steps.join("\n")
      );
    },
    "localizeDefenseTarget": function (power:Power ) : string {
      const defense = power.system.defense;
      return game.i18n.localize(DEFENSE_TYPES[defense]);
    },
    "powerTargetsAbbrev": function (power: Power) : string {
      let retstr = "";
      if (power.system.attacksMax > 1) {
        retstr += `(${power.system.attacksMin}-${power.system.attacksMax})`;
      }
      if (power.isMultiTarget())
      {retstr+= "M";} else  {
        retstr += "S";
      }
      if (power.targets().includes("random"))
      { retstr+= "R"; }
      return retstr;
    },

    "iff": function (cond: boolean, choice1: unknown, choice2: unknown) : unknown {
      return cond ? choice1 : choice2;
    },

    "disableHPMPChange": function () : boolean {
      if (game.user.isGM) {return false;}
      const combat = game.combat as U<PersonaCombat>;
      return (combat != undefined && !combat.isSocial);
    },

    "isSimulated": function (persona: Persona) : boolean {
      const source = persona.source;
      if (source.isShadow() && source.system.creatureType == "daemon") {return true;}
      return source.hasTag("simulated");
    },

    // "armorDR": function (item: InvItem) {
    //   const DS = (PersonaSettings.getDamageSystem() as MainDamageSystem);
    //   return DS.armorDRByEquipment(item);
    // },

    // "armorRating": function (item: InvItem) {
    //   return MainDamageSystem.armor(item);
    // },

    "getModifierTypesByCategory": function (category: U<keyof typeof MODIFIER_CATEGORIES>) {
      if (!category || category.length == 0)
      {return MODIFIERS_TABLE;}
      if (!(category in MODIFIER_CATEGORIES)) {return {};}
      const baseObject = MODIFIER_CATEGORIES[category] ?? {};
      return HTMLTools.createLocalizationObject(baseObject, "persona.modifier");
    },
    "levelSampleArray" : function () : number[] {
      return [1,10,20,30,40,50,60,70,80,90,100];
    },
    "HPAtLevel": function (cl:CClass, lvl: number) : number{
      return cl.getClassMHP(lvl);
    },
    "MPAtLevel": function (cl:CClass, lvl: number) : number{
      return cl.getClassMMP(lvl);
    },

    "canChangePodStatus": function (_actor: PersonaActor)  : boolean {
      if (game.user.isGM) {return true;}
      const combat =  game.combat as PersonaCombat;
      return (combat != undefined && combat.isSocial);

    },
    "tarotFocii": function (actor: PersonaActor) : Focus[] {
      const sortFn = function (a: Focus, b: Focus) {
        return a.requiredLinkLevel() - b.requiredLinkLevel();
      };
      return actor.focii
        .sort( sortFn) ;
    },
    "hasDescriptionText": function(power:Power) : boolean{
      return (power.system.description ?? "").length > 0;
    },

    "baseShadowCostString": function (power: Power) : string {
      if (!power.isPower()) {return "";}
      if (power.isPassive()) {return "-";}
      const cost = EnergyClassCalculator.calcBaseEnergyCost(power);
      return `${Math.round(cost.energyCost)}R${Math.round(cost.energyRequired)}`;

    },

    "canEditBasePersona": function (actor: PersonaActor) : boolean {
      if (game.user.isGM) {return true;}
      if (!actor.isOwner) {return false;}
      if (actor.isPC()) {return true;}
      if (actor.isShadow()) {
        if (actor.isCustomPersona())  {return true;}
      }
      return false;
    },

    "XPRequiredForLevelUp": function (persona: Persona) {
      const level = persona.level;
      return LevelUpCalculator.minXPForEffectiveLevel(level +1);
    },

    "hasMultiplePersonas": function (actor: PersonaActor) : boolean {
      return !actor.personas.hasSoloPersona;
    },

    "PersonaListContainsBasePersona": function (actor: PersonaActor): boolean {
      const basePersona = actor.basePersona;
      return actor.personaList.some( persona=> persona.equals (basePersona));
    },

    "isPersona": function (actor: PersonaActor) : boolean {
      return actor.isShadow() && actor.isPersona();
    },

    "isOwner": function (actor: PersonaActor) : boolean {
      return actor.isOwner;
    },

    "debugMode": function() : boolean {
      return PersonaSettings.debugMode();
    },

    "canUseSideboard": function (persona: Persona) : boolean {
      return persona.user.canUseSideboard();
    },

    "allowManualOpeners": function () : boolean {
      return PersonaSettings.get("allowManualOpeners") ?? false;
    },

    "canMoveToSideboard": function (persona: Persona, power: Power) {
      return persona.canMoveToSideboard(power);
    },

    "resolvedPowerTagList": function (item: Power | Consumable) : string[]{
      return item.system.tags
        .map( tagString =>  {
          const tag = PersonaDB.allTagLinks().get(tagString);
          return tag ? tag.id : tagString;
        });
    },

    "canAccessCompendium": function () {
      return PersonaCompendium.canUseCompendium();
    },

    "isCopyableToCompendium": function (persona: Persona): boolean {
      return persona.user.isPC()
        && PersonaCompendium.canUseCompendium()
        && PersonaCompendium.isCopyableToCompendium(persona);
    },

    "canSummon": function (persona: Persona) : boolean {
      const cost = persona.user.summoningCost;
      return persona.isCompendiumEntry
        && persona.user.isPC()
        && persona.user.system.money >= cost
        && PersonaCompendium.canUseCompendium()
        && persona.user.personas.canAddNewPersona();
    },
    "fusionResult": function (s1: Shadow, s2: Shadow) : U<Shadow> {

      return FusionTable.fusionResult(s1, s2);
    },

    "isFoe": function (actor: PersonaActor) : boolean {
      return actor.isShadow() && !actor.hasPlayerOwner && !actor.isPersona() && !actor.isDMon();
    },

    "deprecationList" : function<T extends string | number, L extends T[] | Record<T, unknown>>(listElement: T, nonDepList: L, fullList: L): L {
      if (!listElement) {return nonDepList;}
      if (Array.isArray(nonDepList)) {
        if (nonDepList.includes(listElement)) {
          return nonDepList;
        }
        return fullList;
      } else {
        if ((nonDepList as Record<T, unknown>)[listElement] != undefined) {
          return nonDepList;
        }
        return fullList;
      }
    },

    "isSwapSelected" : function(actor: PC, persona: Persona) : boolean {
      const sheet = actor.sheet as PCSheet;
      return sheet.personaMoveSelector?.equals( persona) ?? false;
    },

    "isActivePersona": function (actor: PersonaActor, p2: Persona) : boolean {
      if (!actor.isValidCombatant()) {return false;}
      return actor.persona().equals(p2);
    },

    "fusionsInto" : function (shadow: Shadow) {
      const fusionsInto = shadow.fusionsInto();
      const fusionList = fusionsInto
        .map( ([a, b])=> `${a.name}, ${b.name}`)
        .join("\n");
      const tooltip = fusionList;
      const html = `
      <span title="${tooltip}">
        ${fusionsInto.length}
</span>
`;
      return new Handlebars.SafeString(html);
    },

    "fusionsIntoL" : function (shadow: Shadow) {
      const fusionsInto = shadow.fusionsInto(2, 99, true);
      const fusionList = fusionsInto
        .map( ([a, b])=> `${a.name}, ${b.name}`)
        .join("\n");
      const tooltip = fusionList;
      const html = `
      <span title="${tooltip}">
        ${fusionsInto.length}
</span>
`;
      return new Handlebars.SafeString(html);
    },

    "showBonusPowers" : function (persona: Persona) : boolean{
      if (persona instanceof HypotheticalPersona) {return false;}
      return true;
    },

    "fusionableCombinations" : function ( fusor: PC) : FusionCombination[]  {
      return fusor.personas.fusionCombinations
        .filter (comb=> comb.result != undefined)
        .filter (comb=> FusionTable.meetsConditionsToFuse(comb.result!, fusor))
        .sort( (a,b) => a.result!.name.localeCompare(b.result!.name));
    },

    "compendiumFusionOptions" : function ( fusor: PC) : FusionCombination[]  {
      return fusor.personas.compendiumFusionCombinations()
        .filter (comb=> comb.result != undefined)
        .filter (comb=> FusionTable.meetsConditionsToFuse(comb.result!, fusor))
        .sort( (a,b) => a.result!.name.localeCompare(b.result!.name));
    },

    "joinSteps": function (steps: string[]) : string {
      if (!steps || !Array.isArray(steps)) {return "ERROR";}
      return steps.join("\n");
    },

    "joinStepsHTML" : function (steps: string[]) : SafeString {
      return new Handlebars.SafeString(
        steps
        .map(x => `<div>${x}</div>`)
        .join("")
      );
    },

    "compendium" : function () : readonly Shadow[] {
      return PersonaDB.personaCompendium();
    },

    "getPersona": function (actor: ValidAttackers) : Persona {
      return actor.persona();
    },

    "deCompendiumName": function (shadow: PersonaActor) : string {
      return PersonaCompendium.convertToNormalName(shadow.name);
    },

    "showPersonaImage" : function (persona: Persona): boolean {
      if (persona && persona instanceof Persona) {
        return persona.img != persona.user.img;
      }
      return false;
    },

    "isCombatPanelActive" : function () {
      return CombatPanel.isActiveControl();
    },

    "divideTracker": function (op1:{value: number, max: number}) : string{
      try {
        return String(op1.value / op1.max * 100) ;
      } catch {
        return "ERROR";
      }
    },

    "theurgyPercent": function (actor: ValidAttackers) : string {
      if (actor.theurgyMax == 0) {return String(0);}
      return String(Math.round(100 * actor.theurgyVal / actor.theurgyMax));
    },

    "isSpecialPower": function (persona: Persona, power: Power) : boolean {
      try {
        if (!persona.canUsePower(power, false)) {return false;}
        return power.hasTag("theurgy", null);
      } catch (e) {
        Debug(persona, power);
        PersonaError.softFail("Problem with isSpecialPower", e);
        return false;
      }
    },

    "craftingList": function () {
      const CRAFTING_TREASURE_LIST = Object.fromEntries(
        [["", "-"]].concat(
          PersonaDB.craftingItems()
          .map( x=> [x.id, x.name])
        )
      ) as Record<Item["id"], string>;
      return CRAFTING_TREASURE_LIST;
    },

    "cardCraftingList": function() {
      const CARD_CRAFTING_LIST = Object.fromEntries(
        [["", "-"]].concat(
          PersonaDB.craftingItems()
          .filter( x=> x.hasTag("card-crafting", null))
          .map( x=> [x.id, `${x.name} (L ${x.itemLevel()})`])
        )
      ) as Record<Item["id"], string>;
      return CARD_CRAFTING_LIST;
    },

    "ownsOwnEffects": function (owner: PersonaItem | PersonaActor) {
      if (owner instanceof PersonaItem) {
        return owner.itemBase == owner;
      }
      return true;
    },

    "PCs": function () : readonly PC[] {
      return PersonaDB.realPCs();
    },

    "SLWith": function (pc: PC, link: SocialLink) : number {
      return pc.social.getSocialSLWith(link);
    },

    "isDating":  function (pc: PC, link: SocialLink) : boolean {
      return pc.social.isDating(link);
    },

    "cardsFor": function( pc: PC, link: NPC) {
      if (pc == undefined || link  == undefined) {
        PersonaError.softFail("pc or link is null in cardsFor");
        return [];
      }
      try {
        const cards = PersonaSocial.getWeightedCardList(link, pc);
        const percentages = convertToPercentages(cards);
        return percentages;
      } catch {
        return [];
      }
    },

    "convertTagsForList": function (tags: string[]) {
      return tags.map( tag=> {
        const res = TagManager.resolveTag(tag);
        if (res instanceof PersonaItem) {return res.id;}
        return res;
      });
    },

    "percentFormat" : function (num: number) {
      return NumberTools.percentToDecimalPlaces(num, 2);
    },

    "getBaseItem": function<T extends PersonaItem | PersonaActor | PersonaAE> (owner: T) :T  {
      if (owner instanceof PersonaItem) {
        // console.log(`Returning base item for ${owner.name}`);
        return owner.itemBase as T;
      }
      // console.log(`Returning non-base item for ${owner.name}`);
      return owner;
    },

    "isDead": function (actor: ValidAttackers) : boolean {
      try {
        if (!actor || !(actor instanceof PersonaActor)) {return false;}
        return !actor.isAlive();
      } catch (e) {
        PersonaError.softFail(e);
        return false;
      }
    },

    "usedInRecipes": function (item: Carryable) : PersonaItem[] {
      try {
        return PersonaDB.usedInRecipes(item);
      }
      catch (e) {
        PersonaError.softFail(e as Error);
        return [];
      }
    },

  };


} //end of class
