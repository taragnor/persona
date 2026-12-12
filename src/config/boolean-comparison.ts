import { RollTag } from "./roll-tags.js";
import { CardTag } from "./card-tags.js";
import { HTMLTools } from "../module/utility/HTMLTools.js";
import { DeprecatedPrecondition, NonDeprecatedPrecondition, StatusSubtagConditionTarget, UserComparisonTarget } from "./precondition-types.js";
import { PowerType } from "./effect-types.js";
import { DamageType, DamageTypesPlusAffinity } from "./damage-types.js";
import { TarotCard } from "./tarot.js";
import { PowerTag } from "./power-tags.js";
import { StatusEffectId } from "./status-effects.js";
import { SocialLinkIdOrTarot } from "./precondition-types.js";
import { ConditionTarget } from "./precondition-types.js";
import { MultiCheck } from "./precondition-types.js";
import { MultiCheckOrSingle } from "./precondition-types.js";
import { CreatureType } from "./shadow-types.js";
import { ShadowRole } from "./shadow-types.js";
import { DAYS_LIST } from "./days.js";
import { WeatherType } from "./weather-types.js";
import {Defense} from "./defense-types.js";
import {InternalCreatureTag} from "./creature-tags.js";
import {PersonaItem} from "../module/item/persona-item.js";
import {COMBAT_OUTCOME} from "../module/combat/persona-combat.js";

const BASIC_BOOLEAN_COMPARISON_LIST = [
	"cameo-in-scene",
] as const;

const ACTIVE_BOOLEAN_COMPARISON_TARGET_LIST = [
	"power-has",
	"roll-property-is",
	"combat-comparison",
  "actor-property",
	// "is-shadow",
	// "is-pc",
	"has-tag",//universal tag finder
	// "target-owner-comparison",
	// "has-status",
	"status-to-be-inflicted",
	// "is-same-arcana",
	"flag-state",
	"weather-is",
	"weekday-is",
	// "social-target-is",
	// "social-target-is-multi", //can have multiple
	// "shadow-role-is",
	"active-scene-is",
	"is-gm",
	// "has-item-in-inventory",
	// "creature-type-is",
	"social-availability",
	"logical-or",
	"logical-and",
	"scene-clock-name-is",
	// "using-meta-pod",
	// "knows-power",
	// "has-class",
	// "actor-exists",
  "special-boolean",
] as const;

const DEPRECATED_BOOLEAN_COMPARISON_LIST = [
  "has-creature-tag",
  "metaverse-enhanced",
  "power-target-type-is",
  "power-type-is",
  "power-slot-is",
  "damage-type-is",
  "is-consumable",
  "is-critical",
  "is-hit",
  "is-within-ailment-range",
  "is-within-instant-death-range",
  "in-combat",
  "is-dead",
  "engaged",
  "engaged-with",
  "is-enemy",
  "struck-weakness",
  "is-resistant-to",
  "is-distracted",
  "knows-power",
  "has-class",
  "actor-exists",
	"shadow-role-is",
	"target-owner-comparison",
	"has-status",
	"creature-type-is",
	"is-shadow",
	"is-pc",
	"is-same-arcana",
	"using-meta-pod",
	"has-item-in-inventory",
	"arcana-is",
	"social-target-is",
	"social-target-is-multi", //can have multiple
  ...BASIC_BOOLEAN_COMPARISON_LIST
] as const;

const BOOLEAN_COMPARISON_TARGET_LIST = [
	...ACTIVE_BOOLEAN_COMPARISON_TARGET_LIST,
	...DEPRECATED_BOOLEAN_COMPARISON_LIST,
] as const;

const POWER_COMPARISON_SUBLIST_LIST = [
	"power-target-type-is",
	"power-type-is",
	"power-slot-is",
	"damage-type-is",
	"has-tag",
	"power-name-is",
	"is-consumable",
	"power-targets-defense",
] as const;

const ROLL_COMPARISON_SUBLIST_LIST = [
  "is-hit",
  "is-evade",
  "is-fumble",
  "is-critical",
  "is-within-ailment-range",
  "is-within-instant-death-range",
  "is-any-full-miss",
  "is-basic-miss",
] as const;

const ACTOR_PROPERTY_SUBLIST_LIST = [
	"has-status",
  "actor-exists",
  "has-class",
	"knows-power",
	"shadow-role-is",
	"target-owner-comparison",
  "creature-type-is",
	"is-shadow",
	"is-pc",
	"is-same-arcana",
	"using-meta-pod",
	"has-item-in-inventory",
  "can-switch-persona",
	"arcana-is",
	"social-target-is",
	"social-target-is-multi", //can have multiple
] as const;

const COMBAT_COMPARISON_SUBLIST_LIST = [
	"in-combat",
	"engaged",
	"is-dead",
	"engaged-with",
	"is-enemy",
	"in-melee-with",
	"struck-weakness",
	"is-resistant-to",
	"is-vulnerable-to",
	"is-distracted",
  "combat-result-is",
] as const;

const SPECIAL_BOOLEAN_SUBLIST_LIST = [
  "farming-can-harvest",
  "farming-can-plant",
  "room-has-secret",
  "room-has-hazard",
  "room-has-modifier",
  "social-abilities-allowed",
] as const;

export const COMBAT_COMPARISON_SUBLIST = HTMLTools.createLocalizationObject(COMBAT_COMPARISON_SUBLIST_LIST, "persona.preconditions.comparison");

export const ROLL_COMPARISON_SUBLIST = HTMLTools.createLocalizationObject(ROLL_COMPARISON_SUBLIST_LIST, "persona.preconditions.comparison");

export const SPECIAL_BOOLEAN_SUBLIST = HTMLTools.createLocalizationObject(SPECIAL_BOOLEAN_SUBLIST_LIST, "persona.preconditions.booleanSpecial");

export type BooleanComparisonTarget = typeof BOOLEAN_COMPARISON_TARGET_LIST[number];

export const POWER_COMPARISON_SUBLIST = HTMLTools.createLocalizationObject(POWER_COMPARISON_SUBLIST_LIST, "persona.preconditions.comparison");

export const BOOLEAN_COMPARISON_TARGET = HTMLTools.createLocalizationObject(BOOLEAN_COMPARISON_TARGET_LIST,"persona.preconditions.comparison");

export const NONDEPBOOLEAN_COMPARISON_TARGET = HTMLTools.createLocalizationObject(ACTIVE_BOOLEAN_COMPARISON_TARGET_LIST, "persona.preconditions.comparison");

export const ACTOR_PROPERTY_SUBLIST = HTMLTools.createLocalizationObject(ACTOR_PROPERTY_SUBLIST_LIST, "persona.preconditions.comparison");

type ActorProperty = typeof ACTOR_PROPERTY_SUBLIST_LIST[number];


type BasicComparisonTargets = typeof BASIC_BOOLEAN_COMPARISON_LIST[number];

export type BooleanComparisonPC = {
	type : "boolean",
	booleanState : boolean,
	// boolComparisonTarget: BooleanComparisonTarget,
} & (BooleanComparisionSpecifics);

type BooleanComparisionSpecifics =
	NonDeprecatedPrecondition<NonDeprecatedBoolComparisons> | DeprecatedPrecondition<DeprecatedBoolComparisons>;

type NonDeprecatedBoolComparisons = BasicBComparisonPC | NonBasicBoolComparison ;

	type BasicBComparisonPC = {
	boolComparisonTarget:BasicComparisonTargets,
}

type NonBasicBoolComparison =
TagComparisonPC | FlagComparisonPC |   WeatherComparison | WeekdayComparison | SceneComparison | PlayerTypeCheckComparison | SocialComparison | BinaryLogicalComparison | SceneClockNameComparison | StatusInflictComparisonPC | PowerComparison | RollPropertyComparison | CombatComparison | SpecialComparion | ActorPropertyBooleanComparison;
// | CreatureTypeCheckComparion 
;

type PowerComparison = {
	boolComparisonTarget: "power-has",
} & PowerComparisonsSub;

type CombatComparison = {
  boolComparisonTarget: "combat-comparison"
  combatProp : typeof COMBAT_COMPARISON_SUBLIST_LIST[number],
} & CombatComparisonSub;

type CombatComparisonSub = {
	combatProp: 	"engaged-with"  | "is-enemy" | "in-melee-with",
	conditionTarget : ConditionTarget,
	conditionTarget2: ConditionTarget,
} | {
	combatProp: "engaged" | "is-dead" | "is-distracted";
	conditionTarget : ConditionTarget,
} |  {
	combatProp: "in-combat" | "struck-weakness",
} | {
	combatProp:  "is-resistant-to",
	powerDamageType : MultiCheckOrSingle<DamageType>,
	conditionTarget : ConditionTarget,
} |  {
	combatProp:  "is-vulnerable-to",
	powerDamageType : MultiCheckOrSingle<DamageType>,
	conditionTarget : ConditionTarget,
} | {
  combatProp : "combat-result-is",
  combatOutcome: keyof typeof COMBAT_OUTCOME;
};


type RollPropertyComparison = {
	boolComparisonTarget: "roll-property-is",
	rollProp:  typeof ROLL_COMPARISON_SUBLIST_LIST[number];
} & (
	SimpleRollComparison
);

type SimpleRollComparison = {
	//simple Roll Comparisons
	rollProp: Extract< typeof ROLL_COMPARISON_SUBLIST_LIST[number], "is-critical" | "is-hit" | "is-within-ailment-range" | "is-within-instant-death-range" | "is-fumble" | "is-evade" | "is-any-full-miss" | "is-basic-miss">;
};

type PowerComparisonsSub = {
	powerProp: "power-target-type-is",
	powerTargetType: MultiCheck<Power["system"]["targets"]>,
} | {
	powerProp: "power-type-is",
	// powerType : PowerType,
	powerType : MultiCheckOrSingle<PowerType>,
} | {
	powerProp: "power-slot-is",
	slotType: MultiCheck<string>,
} | {
	powerProp: "damage-type-is",
	powerDamageType : MultiCheckOrSingle<DamageTypesPlusAffinity>,
} | {
	powerProp: "has-tag",
	powerTag: MultiCheckOrSingle<Exclude<PowerTag, Tag>>,
} | {
	powerProp: "power-name-is",
	powerId: Power["id"],
} | {
	powerProp: "is-consumable",

} | {
	powerProp: "power-targets-defense",
	defense: MultiCheckOrSingle<Defense>,
} ;

type HasClassComparison = {
	boolComparisonTarget: "has-class",
	classId: MultiCheck<CClass["id"]>;
	conditionTarget: ConditionTarget;
};

type KnowsPowerComparison = {
	boolComparisonTarget: "knows-power";
	powerId: string;
	conditionTarget: ConditionTarget,
};

type ActorExistsComparison =  {
	boolComparisonTarget: "actor-exists";
	conditionTarget: ConditionTarget,
};

type DeprecatedBoolComparisons =
	DeprecatedSimpleComparisons | PowerTypeComparison | PowerTypeComparisonPC | DeprecatedTagComparisons | SlotTypeComparison | DamageTypeComparisonPC | DeprecatedSingleTargetComparison | DeprecatedTwoTargetComparisons | ResistanceCheck | IsEnemyComparison | GeneralActorComparison | ActorExistsComparison | HasClassComparison | KnowsPowerComparison | ShadowRoleComparison   | TwoTargetComparison | StatusComparisonPC | HasItemCheckComparison | TargettedBComparisonPC | ArcanaComparison | SocialTargetIsComparison | SocialTargetIsComparisonMulti | CreatureTypeCheckComparison;

type DeprecatedSimpleComparisons = {
	boolComparisonTarget: "is-critical" | "is-hit" | "is-within-ailment-range" | "is-within-instant-death-range" | "metaverse-enhanced" | "is-consumable"|	"in-combat";
}

type GeneralActorComparison = {
	boolComparisonTarget: "is-pc" | "is-shadow" | "using-meta-pod",
	conditionTarget: ConditionTarget,
};

type CreatureTypeCheckComparison = {
	boolComparisonTarget : "creature-type-is",
	conditionTarget: ConditionTarget,
	creatureType: MultiCheck<CreatureType>,
}

type SceneClockNameComparison = {
	boolComparisonTarget: "scene-clock-name-is";
	clockName: string;
};

type IsEnemyComparison = {
	boolComparisonTarget: "is-enemy",
	conditionTarget: ConditionTarget,
	conditionTarget2: ConditionTarget,
}

export const SOCIAL_CHECKS_LIST = [
	"relationship-type-check",
	"is-social-disabled",
	"is-available",
	"is-dating",
] as const;

export type SocialCheck = typeof SOCIAL_CHECKS_LIST[number];


export const SOCIAL_CHECKS = Object.fromEntries(
	SOCIAL_CHECKS_LIST.map( x=> [x, `persona.preconditions.socialChecks.${x}`])
);

const ITEM_CHECK_TYPE_LIST = [
  "specific-item",
  "has-tag",
] as const;

export const ITEM_CHECK_TYPE = HTMLTools.createLocalizationObject(ITEM_CHECK_TYPE_LIST, "persona.preconditions.itemChecks");


export type SocialComparisonBase = {
	boolComparisonTarget : "social-availability",
	conditionTarget: ConditionTarget,
	socialTypeCheck: SocialCheck,
};

export type SocialComparison = (SocialComparisonBase) &
	(RelationshipTypeComparison | SimpleSocialComparison | TwoPartSocialComparison);

export type TwoPartSocialComparison = {
	socialTypeCheck : "is-available" | "is-dating",
	socialLinkIdOrTarot : SocialLinkIdOrTarot,
};

export type SimpleSocialComparison = {
	socialTypeCheck : "is-social-disabled",
};

export type RelationshipTypeComparison = {
	socialTypeCheck: "relationship-type-check",
	socialLinkIdOrTarot : SocialLinkIdOrTarot,
	relationshipType: string;
};

export type TargettedBComparisonPC = SingleTargetComparison;

type SlotTypeComparison = {
	boolComparisonTarget: "power-slot-is",
	slotType: MultiCheck<string>,
}

type ShadowRoleComparison = {
	boolComparisonTarget: "shadow-role-is",
	conditionTarget: ConditionTarget,
	shadowRole: ShadowRole | MultiCheck<ShadowRole>,
}

// type CreatureTypeCheckComparion = {
// 	boolComparisonTarget : "creature-type-is",
// 	conditionTarget: ConditionTarget,
// 	creatureType: MultiCheck<CreatureType>,
// }

export type SingleTargetComparison = {
	boolComparisonTarget: "is-shadow" | "is-pc" | "is-same-arcana";
	conditionTarget : ConditionTarget,
};

export type DeprecatedSingleTargetComparison = {
	boolComparisonTarget: "engaged" | "is-dead" | "struck-weakness" | "is-distracted";
	conditionTarget : ConditionTarget,
};

type TwoTargetComparison = {
	boolComparisonTarget:	"target-owner-comparison",
	conditionTarget : ConditionTarget,
	conditionTarget2: ConditionTarget,
}

type DeprecatedTwoTargetComparisons = {
	boolComparisonTarget: 	"engaged-with",
	conditionTarget : ConditionTarget,
	conditionTarget2: ConditionTarget,
}

type HasItemCheckComparison = {
	boolComparisonTarget: "has-item-in-inventory",
	conditionTarget: ConditionTarget,
	equipped: boolean,
  itemCheck: U<keyof typeof ITEM_CHECK_TYPE>
} & HasItemCheckSublist;

type HasItemCheckSublist = {
  itemCheck: U<"specific-item">, //allow undefined for old versions that alwasys scanned specific item
	itemId: PersonaItem["id"],
} | {
  itemCheck: "has-tag",
  tagId: MultiCheckOrSingle<string | Tag["id"]>,
};

type SocialTargetIsComparisonMulti = {
	boolComparisonTarget: "social-target-is-multi",
	conditionTarget : ConditionTarget,
	socialLinkIdOrTarot : MultiCheck<string>,
}

type SocialTargetIsComparison = {
	boolComparisonTarget: "social-target-is",
	conditionTarget : ConditionTarget,
	socialLinkIdOrTarot : SocialLinkIdOrTarot,
}

type WeekdayComparison = {
	boolComparisonTarget: "weekday-is",
	booleanState: false,
	days: { [k in typeof DAYS_LIST[number]]: boolean},
}

type PowerTypeComparison = {
	boolComparisonTarget:  "power-target-type-is",
	powerTargetType: MultiCheck<Power["system"]["targets"]>,
}

type StatusComparisonPC = {
	boolComparisonTarget: "has-status",
	status : MultiCheckOrSingle<StatusEffectId>,
	conditionTarget : ConditionTarget,
}

type StatusInflictComparisonPC = {
	boolComparisonTarget: "status-to-be-inflicted",
	status : StatusEffectId | Record<StatusEffectId, boolean>,
};

type TagComparisonPC = GeneralTagComparison;

type DeprecatedTagComparisons =  CreatureTagComparison;

const TAG_COMPARISON_TYPE_LIST = [
	"power",
	"actor",
	"roll",
	"weapon",
  "item-used-consumable",
  "considered-item",
  "status-subtag",
] as const;

type TagComparisonType = typeof TAG_COMPARISON_TYPE_LIST[number];

export const TAG_COMPARISON_TYPES = HTMLTools.createLocalizationObject(TAG_COMPARISON_TYPE_LIST, "persona.comparison.tagType");

type GeneralTagComparison = {
	boolComparisonTarget: "has-tag",
	tagComparisonType : TagComparisonType | undefined,
} & (
	{
	tagComparisonType: "item-used-consumable",
	powerTag: MultiCheckOrSingle<Exclude<PowerTag, Tag>>,
} | {
	tagComparisonType: "power" | undefined,
	powerTag: MultiCheckOrSingle<Exclude<PowerTag, Tag>>,
} | {
	tagComparisonType: "actor",
	creatureTag : MultiCheckOrSingle<InternalCreatureTag | Tag["id"]>,
	conditionTarget : ConditionTarget,
} | {
	tagComparisonType: "roll",
	rollTag: MultiCheckOrSingle<RollTag | CardTag>,
} | {
	tagComparisonType: "weapon",
	rollTag: MultiCheckOrSingle<Tag["id"]>,
	conditionTarget : ConditionTarget,
} | {
  tagComparisonType: "considered-item",
	itemTag: MultiCheckOrSingle<Tag["id"]>,
} | {
  tagComparisonType: "status-subtag",
  statusSubTagId: MultiCheckOrSingle<Tag["id"]>,
	conditionTarget : StatusSubtagConditionTarget,
}
);

type CreatureTagComparison = {
	boolComparisonTarget: "has-creature-tag",
	creatureTag : MultiCheckOrSingle<string>,
	conditionTarget : ConditionTarget,
}

type ArcanaComparison = {
	boolComparisonTarget: "arcana-is",
	conditionTarget: ConditionTarget,
	tarot: TarotCard;
}

type DamageTypeComparisonPC = {
	boolComparisonTarget: "damage-type-is" ,
	powerDamageType : (DamageType) | MultiCheck<DamageType>,
}

type ResistanceCheck = {
	boolComparisonTarget:  "is-resistant-to",
	powerDamageType : DamageType,
	conditionTarget : ConditionTarget,
}

type PowerTypeComparisonPC = {
	boolComparisonTarget: "power-type-is",
	powerType : PowerType,
};

type ActorPropertyBooleanComparison = {
  boolComparisonTarget: "actor-property",
  actorProperty : ActorProperty,
} & ActorPropertyItems;

type ActorPropertyItems = {
  actorProperty: Extract<ActorProperty, "can-switch-persona">,
}
  | GeneralActorComparisonS
  | {
    actorProperty: "has-class",
    classId: MultiCheck<CClass["id"]>;
    conditionTarget: ConditionTarget;
  }
  | {
    actorProperty: "knows-power";
    powerId: string;
    conditionTarget: ConditionTarget,
  }
  | {
    actorProperty: "shadow-role-is",
    conditionTarget: ConditionTarget,
    shadowRole: ShadowRole | MultiCheck<ShadowRole>,
  }
  | {
    actorProperty: "target-owner-comparison",
    conditionTarget : ConditionTarget,
    conditionTarget2: ConditionTarget,
  } | {
    actorProperty: "has-status",
    status : MultiCheckOrSingle<StatusEffectId>,
    conditionTarget : ConditionTarget,
  } | ({
    actorProperty: "has-item-in-inventory",
    conditionTarget: ConditionTarget,
    equipped: boolean,
    itemCheck: U<keyof typeof ITEM_CHECK_TYPE>
  } & HasItemCheckSublist) 
  | {
    actorProperty: "arcana-is",
    conditionTarget: ConditionTarget,
    tarot: TarotCard;
  }
  | {
    actorProperty: "social-target-is-multi",
    conditionTarget : ConditionTarget,
    socialLinkIdOrTarot : MultiCheck<string>,
  }
  | {
    actorProperty: "social-target-is",
    conditionTarget : ConditionTarget,
    socialLinkIdOrTarot : SocialLinkIdOrTarot,
  }
  | {
    actorProperty : "creature-type-is",
    conditionTarget: ConditionTarget,
    creatureType: MultiCheck<CreatureType>,
  }

;


type GeneralActorComparisonS = {
	actorProperty: "is-pc" | "is-shadow" | "using-meta-pod" | "actor-exists" | "is-same-arcana",
	conditionTarget: ConditionTarget,
};


type FlagComparisonPC = {
	boolComparisonTarget: "flag-state",
	flagId : string
	conditionTarget : ConditionTarget,
};

type WeatherComparison = {
	boolComparisonTarget: "weather-is",
	weatherComparison: WeatherType | Record<WeatherType, boolean>,
};

type SceneComparison = {
	boolComparisonTarget: "active-scene-is",
	sceneId: string,
}

type PlayerTypeCheckComparison = {
	boolComparisonTarget: "is-gm",
	userComparisonTarget: UserComparisonTarget,
}


type BinaryLogicalComparison = {
	boolComparisonTarget: "logical-or" | "logical-and",
	comparison1: Precondition,
	comparison2: Precondition,
}


type SpecialComparion = {
  boolComparisonTarget: "special-boolean",
} & (
  FarmingAction
  | RoomQuery
  | SocialAllowedComparison
);

type SocialAllowedComparison = {
  specialType: "social-abilities-allowed",
};

type RoomQuery = {
  specialType:"room-has-secret" | "room-has-hazard",
} | {
  specialType:"room-has-modifier",
  roomModifierId: UniversalModifier["id"],
};

type FarmingAction = {
  specialType: Extract<keyof typeof SPECIAL_BOOLEAN_SUBLIST, "farming-can-plant" | "farming-can-harvest" >
}
