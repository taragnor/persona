import {INSTANT_KILL_LEVELS} from "../module/combat/damage-calc.js";
import {OTHER_CONSEQUENCES} from "../module/datamodel/other-effects.js";
import {UNIVERSAL_MODIFIERS_TYPE} from "../module/datamodel/universal-modifiers-types.js";
import {PersonaItem} from "../module/item/persona-item.js";
import {PersonaDB} from "../module/persona-db.js";
import {VARIABLE_TYPE} from "../module/persona-variables.js";
import {CALCULATION_OPERATION} from "../module/utility/calculation.js";
import {ProgressClock} from "../module/utility/progress-clock.js";
import {ACTOR_PROPERTY_SUBLIST, BOOLEAN_COMPARISON_TARGET, COMBAT_COMPARISON_SUBLIST, ITEM_CHECK_TYPE, NONDEPBOOLEAN_COMPARISON_TARGET, POWER_COMPARISON_SUBLIST, ROLL_COMPARISON_SUBLIST, SOCIAL_CHECKS, SPECIAL_BOOLEAN_SUBLIST, TAG_COMPARISON_TYPES} from "./boolean-comparison.js";
import {CARD_TAGS} from "./card-tags.js";
import {ARITHMETIC_OPERATORS, CONS_TARGETS, CONSEQUENCE_AMOUNT_ACTOR_PROPERTIES, CONSEQUENCE_AMOUNT_TYPES, ITEM_SELECTOR_TYPE, LEVEL_GAIN_TARGETS, SITUATION_PROPERTIES, VARIABLE_ACTIONS} from "./consequence-types.js";
import {CREATURE_TAGS, SHADOW_TAGS} from "./creature-tags.js";
import {DAMAGE_LEVELS, DAMAGE_TYPES_PLUS_AFFINITY, DAMAGETYPES, REALDAMAGETYPES, RESIST_STRENGTHS} from "./damage-types.js";
import {DAYS_LIST} from "./days.js";
import {ALTER_MP_SUBTYPES, ANIMATION_ACTION, ANIMATION_OFFSET, COMBAT_EFFECTS, CONSQUENCETYPES, DAMAGE_SUBTYPES, DUNGEON_ACTIONS, EVENT_CHAIN_ACTIONS, INVENTORY_ACTION, MODIFIER_CONS_TYPES, MODIFIER_VARIABLES, NONDEP_CONSQUENCETYPES, POWERTYPES, PROJECTILE_OPTIONS, SFX_CONSEQUENCE, SHADOW_CHARGE_REQ, SOCIAL_CARD_ACTIONS, TARGETING, TRIGGER_EVENT_CONS} from "./effect-types.js";
import {CONSUMABLE_SUBTYPES} from "./equip-slots.js";
import {EQUIPMENT_TAGS, WEAPON_TAGS} from "./equipment-tags.js";
import {ITEM_PROPERTIES, ITEM_TARGETS, MODIFIER_CATEGORIES_LOCALIZATION, MODIFIERS_TABLE, SPECIAL_PROPERTIES} from "./item-modifiers.js";
import { DEFENSE_TYPES } from "./defense-types.js";
import {COMPARATORS, COMPARISON_GROUPS, NUMERIC_COMPARISON_TARGET, NUMERIC_V2_ACTOR_STATS, NUMERIC_V2_COMPARISON_TARGETS, RESULT_SUBTYPE_COMPARISON, SIMPLE_COMPARATORS} from "./numeric-comparison.js";
import {PERMA_BUFFS} from "./perma-buff-type.js";
import {POWER_TAGS} from "./power-tags.js";
import {CONDITION_TARGETS, PRECONDITIONTYPES, SOCIAL_LINK_OR_TAROT_OTHER, STATUS_SUBTAG_CONDITION_TARGETS, USER_COMPARISON_TARGETS} from "./precondition-types.js";
import {ROLL_TAGS_AND_CARD_TAGS} from "./roll-tags.js";
import {SAVE_TYPES_LOCALIZED} from "./save-types.js";
import {CREATURE_TYPE, SHADOW_ROLE} from "./shadow-types.js";
import {SLOT_TYPES_EXPANDED, SLOTTYPES} from "./slot-types.js";
import {STATUS_EFFECT_DURATION_TYPES, STATUS_EFFECT_TRANSLATION_TABLE} from "./status-effects.js";
import {STUDENT_SKILLS} from "./student-skills.js";
import {TAROT_DECK} from "./tarot.js";
import {TRIGGERS} from "./triggers.js";
import {WEATHER_TYPES} from "./weather-types.js";
import {TREASURE_TABLES} from "./treasure-tables.js";
import {PROBABILITIES, PROBABILITIES_POWER_RARITY} from "./probability.js";
import {HTMLTools} from "../module/utility/HTMLTools.js";
import { ATTACK_RESULT } from "./attack-result-config.js";
import {COMBAT_OUTCOME} from "../module/combat/persona-combat.js";
import {ORDER_PHASES} from "../module/sfx/animation-queue.js";
import {MODIFIER_V2_TARGET} from "../module/bonus-calc.js";
import {CALCULATION_OPERATION_V2} from "../module/utility/calculation-v2.js";

export class PowerStuff {
private static _powerStuffBase: Record<string, unknown>;

	static powerStuffBase() :Record<string, unknown> {
		if (this._powerStuffBase)  {
			return this._powerStuffBase;
		}
		const SocialLinks = Object.fromEntries(
			PersonaDB.socialLinks()
			.map( actor=> [actor.id,actor.name])
		);

    const STATUS_EFFECTS_PLUS = {
      triggered: "Triggering Status",
      ...STATUS_EFFECT_TRANSLATION_TABLE
    };
    const SOCIAL_LINK_OR_TAROT =
    {
      ...SOCIAL_LINK_OR_TAROT_OTHER,
      ...TAROT_DECK,
      ...SocialLinks,
    };


    const DAMAGETYPESPLUS = {
      ...DAMAGETYPES,
    };
    this._powerStuffBase = {
      CALCULATION_OPERATION_V2,
      MODIFIER_V2_TARGET,
      ORDER_PHASES,
      INSTANT_KILL_LEVELS,
      DAMAGE_TYPES_PLUS_AFFINITY,
      CONSUMABLE_SUBTYPES,
      DAMAGE_LEVELS,
      NUMERIC_V2_ACTOR_STATS,
      DAYS_LIST,
      SPECIAL_BOOLEAN_SUBLIST,
      TAROT_DECK,
      NUMERIC_COMPARISON_TARGET,
      ITEM_TARGETS,
      ITEM_PROPERTIES,
      NONDEPBOOLEAN_COMPARISON_TARGET,
      INVENTORY_ACTION,
      COMBAT_COMPARISON_SUBLIST,
      BOOLEAN_COMPARISON_TARGET,
      ROLL_COMPARISON_SUBLIST,
      RESIST_STRENGTHS,
      ARITHMETIC_OPERATORS,
      ITEM_SELECTOR_TYPE,
      CONSEQUENCE_AMOUNT_TYPES,
      COMPARATORS,
      SIMPLE_COMPARATORS,
      NUMERIC_V2_COMPARISON_TARGETS,
      CONDITION_TARGETS,
      OTHER_CONSEQUENCES,
      TRIGGERS: TRIGGERS,
      POWERTYPES : POWERTYPES,
      SLOTTYPES : SLOTTYPES,
      PRECONDITIONTYPES: PRECONDITIONTYPES,
      CONSTYPES: CONSQUENCETYPES,
      NONDEP_CONSTYPES: NONDEP_CONSQUENCETYPES,
      DAMAGETYPES : DAMAGETYPES,
      REALDAMAGETYPES: REALDAMAGETYPES,
      DAMAGETYPESPLUS,
      STATUSEFFECTS: STATUS_EFFECT_TRANSLATION_TABLE,
      STATUS_EFFECTS_PLUS,
      STATUSDURATIONS : STATUS_EFFECT_DURATION_TYPES,
      TARGETING : TARGETING,
      MODIFIER_TARGETS: MODIFIERS_TABLE,
      DEFENSE_TYPES,
      DEFENSES: DEFENSE_TYPES,
      SHADOW_CHARGE_REQ: SHADOW_CHARGE_REQ,
      SLOT_TYPES_EXPANDED: SLOT_TYPES_EXPANDED,
      SAVE_DIFFICULTY: SAVE_TYPES_LOCALIZED,
      WEATHER_TYPES: WEATHER_TYPES,
      SOCIAL_LINK_OR_TAROT,
      STUDENT_SKILLS,
      CONS_TARGETS,
      SHADOW_ROLE,
      SOCIAL_CARD_ACTIONS,
      EVENT_CHAIN_ACTIONS,
      DUNGEON_ACTIONS,
      MODIFIER_CONS_TYPES,
      MODIFIER_VARIABLES,
      DAMAGE_SUBTYPES,
      USER_COMPARISON_TARGETS,
      CREATURE_TYPE,
      ALTER_MP_SUBTYPES,
      ATTACK_RESULT,
      SOCIAL_CHECKS,
      SITUATION_PROPERTIES,
      WEAPON_TAGS,
      CARD_TAGS,
      ACTOR_PROPERTIES: CONSEQUENCE_AMOUNT_ACTOR_PROPERTIES,
      SPECIAL_PROPERTIES: SPECIAL_PROPERTIES,
      COMBAT_OUTCOME,
      ROLL_TAGS_AND_CARD_TAGS,
      VARIABLE_ACTIONS,
      COMBAT_EFFECTS,
      RESULT_SUBTYPE_COMPARISON,
      COMPARISON_GROUPS,
      PERMA_BUFFS,
      TAG_COMPARISON_TYPES,
      VARIABLE_TYPE,
      UNIVERSAL_MODIFIERS_TYPE,
      POWER_RARITY: PROBABILITIES_POWER_RARITY,
      MODIFIER_CATEGORIES_LOCALIZATION: {
        "" : "Any",
        ...MODIFIER_CATEGORIES_LOCALIZATION
      },
      TRIGGER_EVENT_CONS,
      LEVEL_GAIN_TARGETS,
      CALCULATION_OPERATION,
      TREASURE_TABLES,
      PROBABILITIES,
      POWER_COMPARISON_SUBLIST,
      STATUS_SUBTAG_CONDITION_TARGETS,
      ANIMATION_ACTION,
      SFX_CONSEQUENCE,
      ANIMATION_OFFSET,
      PROJECTILE_OPTIONS,
      ITEM_CHECK_TYPE,
      SCENE_WEATHER_TYPES: Object.fromEntries(
        ([""].concat(Object.keys(CONFIG.weatherEffects))).map( x=> [x,x])
      ),
      BOOLEAN_ACTOR_PROPERTIES : ACTOR_PROPERTY_SUBLIST,
    };
    return this._powerStuffBase;
  }

	static powerStuff(): Record<string, unknown> {
		const SOCIAL_LINKS = Object.fromEntries(
			PersonaDB.socialLinks().map(actor => [actor.id, actor.name])
		);
		const CLASSES = Object.fromEntries(
			PersonaDB.classes()
			.map( cl => [cl.id, cl.name])
		);
		SOCIAL_LINKS[""] = "-";
		const SOCIAL_CARDS = Object.fromEntries(
			PersonaDB.allSocialCards()
			.map(card=> [card.id, card.name])
		);
		const SCENES = Object.fromEntries(
			game.scenes.contents
			.map( sc => [sc.id, sc.name])
		);
		SCENES[""] = "-";
		const CLOCKS = Object.fromEntries(
			ProgressClock.allClocks()
			.map(clock => [clock.id, clock.name])
		) ;
		const STORES =
		Object.fromEntries(
			[
				["", "-"],
				...PersonaDB.getAllStores()
				.map ( x => x.actor ? [x.actor.id, x.name] as [string, string] : undefined)
				.filter ( x=> x != undefined)
			]
		);
		const ITEMS = Object.fromEntries( (PersonaDB.allItems() as PersonaItem[])
			.filter( item => item.isAnyItemType())
      .sort( (a,b) => a.name.localeCompare(b.name))
			.map (item => [item.id, item.name])
		);
		const ITEMS_PLUS_NULL = {
			"": "usedItem",
			...ITEMS
		};
		const AE_TIMEOUT_TARGETS = HTMLTools.createLocalizationObject([
			"self", "status", "flag",
		], "persona.preconditions.AETimeoutTargets");
		const RELATIONSHIP_TYPES_LIST = PersonaDB.allSocialCards()
		.flatMap(card => card.system.qualifiers)
		.map(qual=> qual.relationshipName)
		.filter( (val, i, arr) => arr.indexOf(val) == i);
		const RELATIONSHIP_TYPE_OBJECT  = Object.fromEntries(
			RELATIONSHIP_TYPES_LIST
			.map(x=> ([x,x]))
		);
		const UNIFIED_CREATURE_TAGS = PersonaDB.createMergedTagLocList(["actor", "persona"], CREATURE_TAGS);
		const UNIFIED_PERSONA_TAGS = PersonaDB.createMergedTagLocList(["persona"], SHADOW_TAGS);

		const UNIFIED_EQUIPMENT_TAGS = PersonaDB.createMergedTagLocList(["equipment", "enchantment"], EQUIPMENT_TAGS);

    const UNIFIED_ROLL_AND_CARD_TAGS  = PersonaDB.createMergedTagLocList(["roll", "card"], ROLL_TAGS_AND_CARD_TAGS);
    const STATUS_TAGS = { "" : "-",
      ...PersonaDB.tagsOfCategoryLoc("status")
    };
    const TAGS = {
      "": "-",
      ...PersonaDB.createMergedTagLocList( ["power", "equipment"], {...POWER_TAGS, ...EQUIPMENT_TAGS})
    };
    const POWER_TAGS_UNIFIED = {
      ...PersonaDB.createMergedTagLocList( ["power"], {...POWER_TAGS})
    };
    const ROOMMODS = Object.fromEntries(PersonaDB.getSceneAndRoomModifiers().map( mod => [mod.id, mod.name]));
    const SHADOW_SUMMONS = Object.fromEntries(
      PersonaDB.shadows()
      .filter( sh => !sh.isBossOrMiniBossType(true) && !sh.hasRole(['solo', 'treasure-shadow']) && !sh.isCompendiumEntry && !sh.isPersona())
      .sort( (a,b) => a.name.localeCompare(b.name))
      .map (sh => [sh.id, sh.name])
    );
    const STATUS_SUBTAGS = {
      "" : "-",
      ...Object.fromEntries(
        PersonaDB.statusSubTags()
        .map( t => [t.id, t.name])
      ),
    };

    const ROOM_EFFECT_GROUPS = {
      "" : "-",
      ...Object.fromEntries(
        PersonaDB.roomEffectGroups()
        .map( t => [t, t])
      ),
    };

    const data = {
      ...this.powerStuffBase(),
      SOCIAL_LINKS,
      SHADOW_SUMMONS,
      TAGS,
      POWER_TAGS: POWER_TAGS_UNIFIED,
      AE_TIMEOUT_TARGETS,
      COMPENDIUM_TALENTS: Object.fromEntries(
        PersonaDB.allTalents().slice()
        .sort((a,b) => a.name.localeCompare(b.name))
        .map(t=> ([t.id, t.displayedName]))
      ),
      COMPENDIUM_POWERS: Object.fromEntries(
        PersonaDB.allPowersArr().slice()
        .sort((a,b) => a.name.localeCompare(b.name))
        .map(pwr=> ([pwr.id, pwr.displayedName]))
      ),
      CLASSES,
      CLOCKS,
      STORES,
      SCENES,
      ITEMS,
      ROOMMODS,
      ITEMS_PLUS_NULL,
      EQUIPMENT_TAGS: UNIFIED_EQUIPMENT_TAGS,
      CREATURE_TAGS: UNIFIED_CREATURE_TAGS,
      PERSONA_TAGS: UNIFIED_PERSONA_TAGS,
      RELATIONSHIP_TYPE_OBJECT,
      SOCIAL_CARDS,
      ROLL_TAGS_AND_CARD_TAGS: UNIFIED_ROLL_AND_CARD_TAGS,
      STATUS_TAGS,
      STATUS_SUBTAGS,
      ROOM_EFFECT_GROUPS,
    } satisfies Record< string, Record<string, string>>;
    return data;
  }

}

