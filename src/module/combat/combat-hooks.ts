import { PersonaCombat } from "./persona-combat.js";
import { PersonaSocial } from "../social/persona-social.js";
import { PToken } from "./persona-combat.js";
import { StatusEffect } from "../../config/consequence-types.js";
import { PersonaError } from "../persona-error.js";
import { PersonaSockets } from "../persona.js";
import {FlagChangeDiffObject} from "./openers.js";
import {HTMLTools} from "../utility/HTMLTools.js";
import {sleep} from "../utility/async-wait.js";
import {PersonaActor} from "../actor/persona-actor.js";
import {FinalizedCombatResult} from "./finalized-combat-result.js";

export class CombatHooks {

  static init() {

    Hooks.on("updateCombat" , async (combat: PersonaCombat, changes: Record<string, unknown>, diffObject: {direction?: number}) =>  {
      // if (changes.turn != undefined && changes?.turn != combat?._source?.turn) {
      //   console.log(`Reversion Detected (update precheck)! source ${combat._source.turn as string}, real value: ${changes.turn as string}`);
      // }

      // if (changes.turn != undefined) {
      //   console.log(`updateCombat Turn: ${changes.turn as string}`);
      // }
      if (
        (changes.turn == undefined
          && changes.round == undefined)
        || diffObject.direction == undefined) {
        return;
      }
      //new turn
      if (changes.round != undefined) {
        //new round
        if (diffObject.direction > 0 && game.user.isGM) {
          if (combat.isSocial) {
            await PersonaSocial.startSocialCombatRound();
          } else {
            await combat.onNewRound();
          }
        }
      }
      if (diffObject.direction && diffObject.direction != 0) {
        const currentActor = combat?.combatant?.actor;
        if (currentActor && diffObject.direction > 0) {
          if (combat.isSocial) {
            if (currentActor.isPC()) {
              await PersonaSocial.startSocialTurn(currentActor);
            }
          } else {
            if (combat.combatant) {
              combat._debug_turn = changes.turn as number;
              await combat.startCombatantTurn();
            }
          }
        }
      }
      if (changes.turn != undefined && changes?.turn != combat?._source?.turn) {
        console.log(`Reversion Detected! source ${combat._source.turn as string}, real value: ${changes.turn as string}`);
      }
    });

    Hooks.on("updateCombat", (combat: PersonaCombat, diff) => {
      void combat.openers.onUpdateCombat(diff as FlagChangeDiffObject );
    });

    Hooks.on("combatStart", async (combat: PersonaCombat) => {
      const x = combat.turns[0];
      if (x.actor) {
        if (combat.isSocial) {
          await PersonaSocial.startSocialTurn(x.actor as PC);
        } else {
          await combat.runAllCombatantStartCombatTriggers();
          await combat.startCombatantTurn();
        }
      }
    });

    Hooks.on("createCombatant", async (combatant: Combatant<ValidAttackers>) => {
      if (!game.user.isGM) {return;}
      await combatant?.token?.actor?.onAddToCombat();
      if (!combatant.parent?.started) {return;}
      await (combatant.combat as PersonaCombat).runCombatantStartCombatTriggers(combatant);
    });

    Hooks.on("personaCalendarAdvance", () => {
      ui.combat.render(false);
    });

    Hooks.on("renderCombatTracker", (_item: CombatTracker, elem: JQuery<HTMLElement> | HTMLElement, _options: RenderCombatTabOptions) => {
      const combat = PersonaCombat.combat;
      if (!combat) {return;}
      const element = $(elem);
      if (combat.isSocial) {
        PersonaSocial.displaySocialPanel(element);
      } else {
        combat.displayCombatHeader(element);
      }
    });

    Hooks.on("onAddStatus", async function (token: PToken, status: StatusEffect)  {
      if (!game.user.isGM) {
        throw new PersonaError("Somehow non-GM executing this");
      }
      switch (status.id) {
        case "down":
          if (game.combat) {
            const allegiance = token.actor.getAllegiance();
            const standingAllies = game.combat.combatants.contents
              .some(comb => {
                if (!comb.token) {return false;}
                const actor = comb.actor as ValidAttackers;
                return actor.isStanding()
                  && actor.getAllegiance() == allegiance;
              });
            if (!standingAllies) {
              const currentTurnCharacter = (game.combat as PersonaCombat).combatant?.actor;
              if (!currentTurnCharacter) {break;}
              if (currentTurnCharacter.isShadow()) {
                await PersonaCombat.allOutAttackPrompt();
              } else {
                PersonaSockets.simpleSend("QUERY_ALL_OUT_ATTACK", {}, game.users
                  .filter( user=> currentTurnCharacter.testUserPermission(user, "OWNER") && !user.isGM )
                  .map( usr=> usr.id)
                );
              }
            }
          }
          break;
        default:
      }
    });


    Hooks.on("socketsReady", () => {
      PersonaSockets.setHandler("QUERY_ALL_OUT_ATTACK", () => {
        void PersonaCombat.allOutAttackPrompt();
      });
      PersonaSockets.setHandler("REQUEST_TEAMWORK", (data) => {
        void PersonaCombat.onTeamworkRequest(data);
      });
    });

    Hooks.on("renderChatMessageHTML", (_msg, html) => {
      const elem = $(html);
      PersonaCombat.addOpeningActionListeners(elem);
      if (PersonaCombat.combat && !PersonaCombat.combat.isSocial) {
        PersonaCombat.combat.followUp.activateListeners(elem);
      }
    });

    Hooks.on("renderChatMessageHTML", (_msg, elem) => {
      $(elem).find('.outer-roll-block').on('click', (ev) => void PersonaCombat._openRollBlock(ev));
    });

    Hooks.on("deleteToken", async (tok: TokenDocument<PersonaActor>) => {
      tok.actor?.clearCache();
      await sleep(1000); //wait a bit to see if something else deletes the combatant
      tok.actor?.clearCache();
      const combatants = PersonaCombat.combat
        ?.combatants.contents
        .filter( comb => comb.token == tok);
      for (const comb of (combatants ?? [])) {
        try {
          await comb.delete();
        } catch {
          PersonaError.softFail(`Failed to Delete ${comb.id} when deleting token ${tok.id}`);
        }
      }
    });

    //flashing text
    Hooks.on("renderChatMessageHTML", (_msg, content) => {
      if (!PersonaCombat.combat) {return;}
      const header = $(content).find(".start-turn-header");
      if (header.length == 0) {return;}
      const combatantId = HTMLTools.getClosestDataSafe(header, "combatant-id", "");
      if (!combatantId) {return;}
      const combatant = PersonaCombat.combat.combatant;
      if (!combatant) {return;}
      if (combatant.id  == combatantId
        && combatant.actor.hasPlayerOwner
        && combatant.actor.isOwner
        && !game.user.isGM) {
        console.log(`Adding flash to ${combatant.name} msg`);
        header.addClass("flashing");
        return;
      }
    });

    Hooks.on("renderCombatTracker", (_tracker, _user, _options)  => {
      const combat = PersonaCombat.combat;
      if (!combat || !combat.isSocial) {return;}
      console.log("Closing Combat popout");
      setTimeout( () => ui.combat?.popout?.close(), 250);
    });

    Hooks.on("hourglassExpire", (_hourglass: object) => {
      PersonaCombat.combat?.onHourglassExpire();
    });

  }


} //end of class

declare global {
  interface HOOKS {
    'onUsePower': (power: UsableAndCard, user: PToken, defender: PToken) => unknown;
    'hourglassExpire' : (hourglass: unknown) => unknown;
    'usedPower': (attacker: PToken, power: UsableAndCard, result: FinalizedCombatResult) => unknown;
  }
}

