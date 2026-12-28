import { diagnostic, normalizeHookElement, versionInfo } from "./compat/runtime.mjs";
import { DocumentSheetConfig, CoreActorSheetV1, CoreItemSheetV1 } from "./compat/applications.mjs";
import { CAMC } from "./config.mjs";
import { CAMCActor } from "./actor/actor.mjs";
import { CAMCActorSheet } from "./actor/actor-sheet.mjs";
import { CAMCNpcSheet } from "./actor/npc-sheet.mjs";
import { CAMCCommunitySheet } from "./actor/community-sheet.mjs";
import { CAMCMotoSheet } from "./actor/moto-sheet.mjs";
import { CAMCItem } from "./item/item.mjs";
import { CAMCItemSheet } from "./item/item-sheet.mjs";
import { YsystemDice } from "./dice/ysystem-dice.mjs";
import { CAMCContentImporter } from "./content/importer.mjs";
import { generateRandomMount } from "./mount/mount-generator.mjs";
import { generateRandomCharacter, generateRandomNpc, generateRandomCommunity } from "./generator/camc-generators.mjs";
import { validateMotoModEquip } from "./rules/vehicle-mods.mjs";
import { computeCarryTotals, getLinkedMountSync, formatCarrySlots } from "./rules/carry.mjs";
import { escapeHtml } from "./utils/sheet-utils.mjs";
import { cargarCatalogo } from "./content/catalogo.mjs";
import { tirarSalvacion, resolverSuceso, tirarSucesoComunidad } from "./actor/comunidad.mjs";
import { nuevaSesion, finDeAventura } from "./session/sesion.mjs";
import { AsistenteCreacion } from "./apps/creacion.mjs";
import * as R from "./rules/reglas.mjs";
import { registrarAccesibilidad } from "./ui/accesibilidad.mjs";
import { registrarTutorial, abrirTutorial, ofrecerTutorial } from "./ui/tutorial.mjs";

Hooks.once("init", async () => {
  console.log(`CAMC | Inicializando Cuervos de Asgard Motor Club · Foundry ${versionInfo().version}`);

  CONFIG.CAMC = CAMC;
  CONFIG.Actor.documentClass = CAMCActor;
  CONFIG.Item.documentClass = CAMCItem;
  // El desempate (DES, INT, PER, Agilidad) va como fracción < 0,5: con 0 decimales el rastreador muestra el total entero.
  CONFIG.Combat.initiative = { formula: "1d6 + @combate.iniciativa + @combate.desempate", decimals: 0 };


  DocumentSheetConfig.unregisterSheet(Actor, "core", CoreActorSheetV1);
  DocumentSheetConfig.registerSheet(Actor, CAMC.systemId, CAMCActorSheet, { types: ["personaje"], makeDefault: true, label: "CAMC.Personaje" });
  DocumentSheetConfig.registerSheet(Actor, CAMC.systemId, CAMCNpcSheet, { types: ["pnj"], makeDefault: true, label: "CAMC.PNJ" });
  DocumentSheetConfig.registerSheet(Actor, CAMC.systemId, CAMCCommunitySheet, { types: ["comunidad"], makeDefault: true, label: "CAMC.Comunidad" });
  DocumentSheetConfig.registerSheet(Actor, CAMC.systemId, CAMCMotoSheet, { types: ["moto"], makeDefault: true, label: "CAMC.Moto" });

  DocumentSheetConfig.unregisterSheet(Item, "core", CoreItemSheetV1);
  DocumentSheetConfig.registerSheet(Item, CAMC.systemId, CAMCItemSheet, { makeDefault: true, label: "CAMC.Item" });

  registerHandlebarsHelpers();

  await foundry.applications.handlebars.loadTemplates([
    `systems/${CAMC.systemId}/templates/apps/creacion.hbs`,
    `systems/${CAMC.systemId}/templates/actor/character-sheet.hbs`,
    `systems/${CAMC.systemId}/templates/actor/npc-sheet.hbs`,
    `systems/${CAMC.systemId}/templates/actor/community-sheet.hbs`,
    `systems/${CAMC.systemId}/templates/actor/moto-sheet.hbs`,
    `systems/${CAMC.systemId}/templates/item/item-sheet.hbs`,
    `systems/${CAMC.systemId}/templates/chat/roll-card.hbs`
  ]);
});

Hooks.once("setup", () => {
  registrarAccesibilidad();
  registrarTutorial();
  game.settings.register(CAMC.systemId, "contentVersion", {
    name: "CAMC.Settings.ContentVersion.Name",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  game.settings.register(CAMC.systemId, "autoImportContent", {
    name: "CAMC.Settings.AutoImportContent.Name",
    hint: "CAMC.Settings.AutoImportContent.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(CAMC.systemId, "resistenciaAutomatica", {
    name: "CAMC.Settings.ResistenciaAutomatica.Name",
    hint: "CAMC.Settings.ResistenciaAutomatica.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      pj: "CAMC.Settings.ResistenciaAutomatica.Pj",
      todos: "CAMC.Settings.ResistenciaAutomatica.Todos",
      ninguno: "CAMC.Settings.ResistenciaAutomatica.Ninguno"
    },
    default: "pj"
  });

  game.settings.register(CAMC.systemId, "compactSheets", {
    name: "CAMC.Settings.CompactSheets.Name",
    hint: "CAMC.Settings.CompactSheets.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => document.body.classList.toggle("camc-compact", game.settings.get(CAMC.systemId, "compactSheets"))
  });

  game.settings.register(CAMC.systemId, "characterPortraitMode", {
    name: "CAMC.Settings.CharacterPortraitMode.Name",
    hint: "CAMC.Settings.CharacterPortraitMode.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      framed: "CAMC.Settings.CharacterPortraitMode.Framed",
      standee: "CAMC.Settings.CharacterPortraitMode.Standee"
    },
    default: "framed",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCActorSheet || app instanceof CAMCNpcSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "characterPortraitScale", {
    name: "CAMC.Settings.CharacterPortraitScale.Name",
    hint: "CAMC.Settings.CharacterPortraitScale.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "35": "35%",
      "45": "45%",
      "55": "55%",
      "65": "65%",
      "75": "75%",
      "90": "90%",
      "110": "110%",
      "130": "130%",
      "150": "150%",
      "175": "175%",
      "200": "200%",
      "250": "250%",
      "300": "300%",
      "350": "350%",
      "400": "400%"
    },
    default: "45",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCActorSheet || app instanceof CAMCNpcSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "characterBannerScale", {
    name: "CAMC.Settings.CharacterBannerScale.Name",
    hint: "CAMC.Settings.CharacterBannerScale.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "50": "50%",
      "75": "75%",
      "90": "90%",
      "100": "100%",
      "110": "110%",
      "125": "125%",
      "150": "150%",
      "175": "175%",
      "200": "200%",
      "250": "250%",
      "300": "300%",
      "350": "350%",
      "400": "400%"
    },
    default: "100",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCActorSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "npcPortraitMode", {
    name: "CAMC.Settings.NpcPortraitMode.Name",
    hint: "CAMC.Settings.NpcPortraitMode.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      framed: "CAMC.Settings.CharacterPortraitMode.Framed",
      standee: "CAMC.Settings.CharacterPortraitMode.Standee"
    },
    default: "framed",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCNpcSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "npcPortraitScale", {
    name: "CAMC.Settings.NpcPortraitScale.Name",
    hint: "CAMC.Settings.NpcPortraitScale.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "35": "35%",
      "45": "45%",
      "55": "55%",
      "65": "65%",
      "75": "75%",
      "90": "90%",
      "110": "110%",
      "130": "130%",
      "150": "150%",
      "175": "175%",
      "200": "200%",
      "250": "250%",
      "300": "300%",
      "350": "350%",
      "400": "400%"
    },
    default: "55",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCNpcSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "npcBannerScale", {
    name: "CAMC.Settings.NpcBannerScale.Name",
    hint: "CAMC.Settings.NpcBannerScale.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "50": "50%",
      "75": "75%",
      "90": "90%",
      "100": "100%",
      "110": "110%",
      "125": "125%",
      "150": "150%",
      "175": "175%",
      "200": "200%",
      "250": "250%",
      "300": "300%",
      "350": "350%",
      "400": "400%"
    },
    default: "100",
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCNpcSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "vestCalibration", {
    name: "CAMC.Settings.VestCalibration.Name",
    hint: "CAMC.Settings.VestCalibration.Hint",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
    onChange: () => Object.values(ui.windows).forEach(app => {
      if (app instanceof CAMCActorSheet) app.render(false);
    })
  });

  game.settings.register(CAMC.systemId, "vestSlotOverridesV2", {
    name: "CAMC.Settings.VestSlotOverrides.Name",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register(CAMC.systemId, "skillEditUnlocked", {
    name: "CAMC.Settings.SkillEditUnlocked.Name",
    hint: "CAMC.Settings.SkillEditUnlocked.Hint",
    scope: "client",
    config: false,
    type: Boolean,
    default: false
  });
});

Hooks.once("ready", async () => {
  game.camc = {
    compatibility: diagnostic,
    config: CAMC,
    dice: YsystemDice,
    generateRandomMount,
    generators: {
      character: generateRandomCharacter,
      npc: generateRandomNpc,
      community: generateRandomCommunity,
      mount: generateRandomMount
    },
    importContent: CAMCContentImporter.importAll.bind(CAMCContentImporter),
    nuevaSesion,
    finDeAventura,
    creacionGuiada: actor => new AsistenteCreacion(actor).render(true),
    tutorial: abrirTutorial,
    sucesoComunidad: tirarSucesoComunidad
  };

  document.body.classList.toggle("camc-compact", game.settings.get(CAMC.systemId, "compactSheets"));
  try { await cargarCatalogo(); } catch (error) { console.error("CAMC | No se pudo cargar el catálogo de contenido", error); }
  if (game.user.isGM) await migrarSaludInicial();

  if (game.user.isGM && game.settings.get(CAMC.systemId, "autoImportContent")) {
    await CAMCContentImporter.importAll();
  }
  ofrecerTutorial();
});

Hooks.once("ready", () => {
  // Retransmite al DJ activo las peticiones de aplicar daño que llegan de jugadores sin
  // permiso directo sobre el objetivo (p. ej. un PJ dañando a un PNJ que no controla).
  // El daño y la categoría se leen del mensaje de chat, no de la petición; el remitente lo pone el servidor.
  game.socket.on(`system.${CAMC.systemId}`, async (data, remitente) => {
    if (data?.action !== "apply-damage" || !game.user.isGM) return;
    if (game.user.id !== game.users.activeGM?.id) return;
    const quien = game.users.get(remitente);
    const accion = game.messages.get(data.messageId)?.getFlag(CAMC.systemId, "chatAction");
    const damage = Math.floor(Number(accion?.total));
    if (!quien || accion?.type !== "damage" || !(damage > 0)) return;
    const actor = await fromUuid(String(data.actorUuid ?? ""));
    if (!(actor instanceof Actor) || actor.pack || typeof actor.aplicarDano !== "function") return;
    const result = await actor.aplicarDano(damage, { categoria: accion.categoria ?? "" });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker(),
      content: `<div class="camc-chat-card dano-aplicado"><header><strong>Daño aplicado</strong><span>vía ${escapeHtml(quien.name)}</span></header><p>${escapeHtml(actor.name)}: ${result.final} Salud (${result.bruto} - protección ${result.proteccion})</p></div>`
    });
  });
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  const element = normalizeHookElement(html);
  if (!element) return;
  const root = $(element);
  root.find("[data-camc-action='apply-damage']").on("click", ev => applyDamageFromChat(message, ev));
  root.find("[data-camc-action='reroll-proeza']").on("click", ev => { ev.preventDefault(); YsystemDice.gastarProezaParaRepetir(message); });
  root.find("[data-camc-action='proeza-dano']").on("click", ev => { ev.preventDefault(); YsystemDice.gastarProezasEnDano(message, ev.currentTarget.dataset.n); });
  root.find("[data-camc-action='suceso-salvacion']").on("click", ev => { ev.preventDefault(); tirarSalvacion(message); });
  root.find("[data-camc-action='suceso-resolver']").on("click", ev => { ev.preventDefault(); resolverSuceso(message, ev.currentTarget.dataset.salvado === "1"); });
  root.find("[data-camc-action='apply-defecto']").on("click", ev => { ev.preventDefault(); YsystemDice.openDefectoDialog(message); });
  root.find("[data-camc-action='roll-defecto']").on("click", ev => { ev.preventDefault(); YsystemDice.rollDefectoPendiente(message); });
  root.find(".camc-gm-only").toggle(Boolean(game.user.isGM));
  root.find(".camc-chat-actions-row").each((_, row) => {
    const $row = $(row);
    const remaining = $row.children().filter((_, el) => el.style.display !== "none");
    if (!remaining.length) $row.hide();
  });
  activateCamcContextMenu(root);
});

/** Botones en el directorio de actores: el tutorial para todos y el ritmo de campaña para el DJ. */
Hooks.on("renderActorDirectory", (_app, html) => {
  const element = normalizeHookElement(html);
  if (!element || element.querySelector(".camc-campaign-tools")) return;
  const caja = document.createElement("div");
  caja.className = "camc-campaign-tools";
  const dj = game.user.isGM
    ? `<button type="button" data-camc="sesion"><i class="fas fa-play"></i> Nueva sesión</button><button type="button" data-camc="aventura"><i class="fas fa-flag-checkered"></i> Fin de aventura</button>`
    : "";
  caja.innerHTML = `${dj}<button type="button" data-camc="tutorial"><i class="fas fa-graduation-cap"></i> Tutorial</button>`;
  caja.querySelector('[data-camc="sesion"]')?.addEventListener("click", () => nuevaSesion());
  caja.querySelector('[data-camc="aventura"]')?.addEventListener("click", () => finDeAventura());
  caja.querySelector('[data-camc="tutorial"]').addEventListener("click", () => abrirTutorial());
  const cabecera = element.querySelector(".directory-header");
  if (cabecera) cabecera.after(caja); else element.prepend(caja);
});

for (const hook of ["renderActorSheet", "renderItemSheet", "renderDialog"]) {
  Hooks.on(hook, (_app, html) => activateCamcContextMenu(html?.find ? html : $(html)));
}

Hooks.on("preUpdateItem", (item, changes, _options, userId) => validateCamcCarryUpdate(item, changes, userId));
Hooks.on("updateItem", (item, changes) => syncCamcLinkedMountLoad(item, changes));
Hooks.on("updateActor", (actor, changes) => syncCamcLinkedMountExtraSaddlebags(actor, changes));

// Retrato genérico de PJ/PNJ hasta que se le ponga el definitivo: solo se aplica si el
// actor se crea sin imagen propia (en blanco o con el icono genérico de Foundry), para no
// pisar un retrato ya elegido al duplicar, importar o generar un personaje/PNJ concreto.
Hooks.on("preCreateActor", (document, data) => {
  const defaultImg = { personaje: CAMC.assets.personajeDefaultImg, pnj: CAMC.assets.pnjDefaultImg, comunidad: CAMC.assets.logo }[data.type];
  if (!defaultImg) return;
  const currentImg = data.img;
  if (currentImg && currentImg !== "icons/svg/mystery-man.svg") return;
  document.updateSource({ img: defaultImg, "prototypeToken.texture.src": defaultImg });
});

/** Tira 1D de Salud y llena las proezas al crear un PJ a mano (pp. 47-48). */
Hooks.on("preCreateActor", (document, data) => {
  if (data.type !== "personaje") return;
  const fue = Number(data.system?.atributos?.fue?.value ?? 0);
  const int = Number(data.system?.atributos?.int?.value ?? 0);
  const guardada = Number(data.system?.combate?.salud?.roll_inicial ?? 0);
  const d6 = guardada >= 1 ? guardada : Math.ceil(CONFIG.Dice.randomUniform() * 6);
  const cambios = { "system.combate.salud.roll_inicial": d6 };
  if (data.system?.combate?.salud?.value === undefined) cambios["system.combate.salud.value"] = R.saludMaxima(fue, d6);
  if (data.system?.combate?.proezas?.value === undefined) cambios["system.combate.proezas.value"] = R.proezasIniciales(fue, int);
  document.updateSource(cambios);
});

/**
 * Las proezas máximas dependen de FUE e INT: si el PJ las tenía al completo, al cambiar un atributo
 * vuelve a tenerlas al completo con el nuevo máximo (no al revés: gastar proezas no las rellena).
 */
Hooks.on("preUpdateActor", (actor, changes) => {
  if (actor.type !== "personaje") return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  if (!("system.atributos.fue.value" in flat || "system.atributos.int.value" in flat)) return;
  if ("system.combate.proezas.value" in flat) return;
  const completo = Number(actor.system.combate?.proezas?.value ?? 0) >= Number(actor.system.combate?.proezas?.max ?? 0);
  if (!completo) return;
  const fue = Number(flat["system.atributos.fue.value"] ?? actor.system.atributos?.fue?.value ?? 0);
  const int = Number(flat["system.atributos.int.value"] ?? actor.system.atributos?.int?.value ?? 0);
  changes.system ??= {}; changes.system.combate ??= {}; changes.system.combate.proezas ??= {};
  changes.system.combate.proezas.value = R.proezasIniciales(fue, int, actor.tieneTalento("lider_nato") ? 2 : 0);
});

/** Avisos al DJ cuando la Reputación cambia de rango con efecto en la Moral (p. 119) o las Faltas llegan a tres (p. 56). */
Hooks.on("preUpdateActor", (actor, changes, options) => {
  if (actor.type !== "personaje") return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  options.camcAntes = { reputacion: Number(actor.system.reputacion?.value ?? 6), faltas: Number(actor.system.faltas?.value ?? 0) };
  if ("system.reputacion.value" in flat) changes.system.reputacion.value = R.limitarReputacion(Number(flat["system.reputacion.value"]));
});
Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (actor.type !== "personaje" || game.user.id !== userId || !options.camcAntes) return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  const aviso = html => ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM"), content: `<div class="camc-chat-card"><header><strong>${escapeHtml(actor.name)}</strong></header>${html}</div>` });
  if ("system.reputacion.value" in flat) {
    const antes = R.efectoMoralReputacion(options.camcAntes.reputacion);
    const ahora = R.efectoMoralReputacion(Number(actor.system.reputacion.value));
    if (antes !== ahora) {
      const rango = R.rangoReputacion(Number(actor.system.reputacion.value));
      aviso(`<p>Reputación <strong>${actor.system.reputacion.value}</strong> (${rango}). ${ahora < 0 ? "A este rango la comunidad pierde 1 punto de Moral." : ahora > 0 ? "A este rango la comunidad gana 1 punto de Moral." : "Ya no afecta a la Moral de la comunidad."}</p>`);
    }
  }
  if ("system.faltas.value" in flat && Number(actor.system.faltas.value) >= R.FALTAS_PARA_CASTIGO && options.camcAntes.faltas < R.FALTAS_PARA_CASTIGO) {
    aviso(`<p>Tres Faltas contra su Virtud (${escapeHtml(actor.system.biografia?.virtud ?? "")}): su dios patrón le impone un castigo a criterio del DJ (perder el don, confundirle en combate, un defecto adicional…).</p>`);
  }
});

/** PJ anteriores a guardar la tirada de Salud inicial: se fija la que ya usaban, para que no cambie. */
async function migrarSaludInicial() {
  for (const actor of game.actors.filter(a => a.type === "personaje" && !(Number(a.system.combate?.salud?.roll_inicial) >= 1))) {
    const fue = Number(actor.system.atributos?.fue?.value ?? 0);
    await actor.update({ "system.combate.salud.roll_inicial": actor._saludRollInicial(fue) });
  }
}

function registerHandlebarsHelpers() {
  Handlebars.registerHelper("camcLabel", (collection, key) => CAMC[collection]?.[key]?.label ?? key);
  Handlebars.registerHelper("camcAsset", key => CAMC.assets?.[key] ?? "");
  Handlebars.registerHelper("attrShort", key => CAMC.atributos[key]?.short ?? String(key).toUpperCase());
  Handlebars.registerHelper("attrLabel", key => CAMC.atributos[key]?.label ?? key);
  Handlebars.registerHelper("skillLabel", key => key === "resistencia_fisica" ? "Resistencia Física" : (CAMC.habilidades[key]?.label ?? key));
  Handlebars.registerHelper("add", (a, b) => Number(a) + Number(b));
  Handlebars.registerHelper("sub", (a, b) => Number(a) - Number(b));
  Handlebars.registerHelper("mul", (a, b) => Number(a) * Number(b));
  Handlebars.registerHelper("concat", (...args) => args.slice(0, -1).join(""));
  Handlebars.registerHelper("eq", (a, b) => a === b);
  Handlebars.registerHelper("ne", (a, b) => a !== b);
  Handlebars.registerHelper("gt", (a, b) => Number(a) > Number(b));
  Handlebars.registerHelper("lt", (a, b) => Number(a) < Number(b));
  Handlebars.registerHelper("or", (a, b) => a || b);
  Handlebars.registerHelper("and", (a, b) => a && b);
  Handlebars.registerHelper("not", a => !a);
  Handlebars.registerHelper("includes", (arr, value) => Array.isArray(arr) && arr.includes(value));
  Handlebars.registerHelper("lower", value => String(value ?? "").toLowerCase());
  Handlebars.registerHelper("pct", (value, max) => {
    value = Number(value) || 0; max = Number(max) || 1;
    return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  });
  Handlebars.registerHelper("select", function(selected, options) {
    return options.fn(this).replace(new RegExp(` value=["']${selected}["']`), `$& selected`);
  });
}

async function applyDamageFromChat(message, event) {
  event.preventDefault();
  const data = message.getFlag(CAMC.systemId, "chatAction") ?? {};
  if (data.type !== "damage") return;
  const damage = Math.max(0, Number(data.total ?? event.currentTarget.dataset.damage ?? 0));
  if (!damage) return ui.notifications.warn("No hay daño que aplicar.");

  const targets = Array.from(game.user.targets ?? []).map(token => token.actor).filter(Boolean);
  const controlled = globalThis.canvas?.tokens?.controlled?.map(token => token.actor).filter(Boolean) ?? [];
  const actors = targets.length ? targets : controlled;
  const uniqueActors = Array.from(new Map(actors.map(actor => [actor.uuid, actor])).values());
  if (!uniqueActors.length) return ui.notifications.warn("Selecciona o marca como objetivo al actor que recibirá el daño.");

  const results = [];
  let relayed = 0;
  for (const actor of uniqueActors) {
    if (typeof actor.aplicarDano !== "function") continue;
    if (game.user.isGM || actor.isOwner) {
      const result = await actor.aplicarDano(damage, { categoria: data.categoria ?? "" });
      results.push(`${actor.name}: ${result.final} Salud (${result.bruto} - protección ${result.proteccion})`);
    } else {
      // Sin permiso directo (p. ej. un jugador aplicando daño a un PNJ que no controla):
      // se retransmite al DJ activo para que sea él quien haga el cambio.
      game.socket.emit(`system.${CAMC.systemId}`, {
        action: "apply-damage",
        actorUuid: actor.uuid,
        messageId: message.id
      });
      relayed++;
    }
  }
  if (relayed) ui.notifications.info(`Solicitud de daño enviada al DJ para ${relayed} objetivo(s) que no controlas.`);
  if (!results.length && !relayed) return ui.notifications.warn("Los objetivos seleccionados no usan las reglas de Salud de CAMC.");
  if (!results.length) return;

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker(),
    content: `<div class="camc-chat-card dano-aplicado"><header><strong>Daño aplicado</strong><span>auto</span></header><p>${results.join("<br>")}</p></div>`
  });
}

function activateCamcContextMenu(html) {
  const element = normalizeHookElement(html);
  if (!element) return;
  const root = $(element);
  const scope = root.find(".camc-sheet, .camc-dialog, .camc-chat-card").addBack(".camc-sheet, .camc-dialog, .camc-chat-card");
  if (!scope.length) return;
  scope.off("contextmenu.camc-help").on("contextmenu.camc-help", "*", event => {
    if (event.target.closest(".camc-vest-stage,.camc-vest-canvas,.camc-vest-base,.camc-vest-patch,.camc-vest-slot-guide")) return;
    const target = event.target.closest("button,input,select,textarea,a,.item,.camc-item-row,.camc-skill-row,.camc-attr-card,.camc-resource-card,.camc-derived-mini,.camc-panel,.camc-tabs,.camc-chat-card,label");
    if (!target || !scope[0].contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    showCamcContextMenu(event, buildCamcContext(target));
  });
  $(document).off("mousedown.camc-help keydown.camc-help").on("mousedown.camc-help keydown.camc-help", event => {
    if (event.type === "keydown" && event.key !== "Escape") return;
    if (event.type === "mousedown" && event.target.closest(".camc-context-menu")) return;
    $(".camc-context-menu").remove();
  });
}

function buildCamcContext(element) {
  const button = element.closest("button,a");
  const input = element.closest("input,select,textarea");
  const item = element.closest("[data-item-id]");
  const skillElement = element.closest("[data-skill]");
  const panel = element.closest(".camc-panel");
  const label = element.closest("label");
  const title = cleanText(element.getAttribute("title"))
    || cleanText(button?.getAttribute("title"))
    || cleanText(label?.querySelector("span")?.textContent)
    || cleanText(panel?.querySelector(".camc-panel-title")?.textContent)
    || cleanText(element.textContent)
    || "Elemento CAMC";

  const lines = [];
  const skillKey = skillElement?.dataset?.skill;
  const skill = CAMC.habilidades[skillKey];
  const doc = item ? findCamcDocumentForElement(item, item.dataset.itemId) : null;
  if (skill) {
    lines.push(`<b>${escapeHtml(skill.label)}</b>`);
    lines.push(escapeHtml(skill.descripcion ?? "Habilidad del personaje."));
    lines.push(`Atributo base: ${escapeHtml(CAMC.atributos[skill.atributo]?.label ?? skill.atributo)}`);
  } else if (item) {
    const name = cleanText(doc?.name) || cleanText(item.querySelector(".camc-row-name, b, button")?.textContent) || "Elemento de inventario";
    lines.push(`<b>${escapeHtml(name)}</b>`);
    lines.push(...buildCamcItemHelp(doc));
  } else {
    lines.push(`<b>${escapeHtml(title)}</b>`);
  }

  lines.push(...buildCamcFieldHelp(input));
  const role = describeCamcElement(element, button, input);
  if (role) lines.push(role);
  if (input?.name) lines.push(`Campo de datos: ${escapeHtml(input.name)}`);
  if (element.dataset?.tab) lines.push(`Pestaña: ${escapeHtml(element.dataset.tab)}`);
  if (skillKey && !skill) lines.push(`Habilidad: ${escapeHtml(skillKey)}`);
  if (element.dataset?.type) lines.push(`Tipo: ${escapeHtml(element.dataset.type)}`);
  if (element.dataset?.action) lines.push(`Acción: ${escapeHtml(element.dataset.action)}`);
  if (element.dataset?.itemId) lines.push(`ID: ${escapeHtml(element.dataset.itemId)}`);

  return lines;
}

function describeCamcElement(element, button, input) {
  const e = button || input || element;
  const classes = e.classList;
  if (classes.contains("item-edit")) return "Acción: editar y abrir la ficha de este elemento.";
  if (classes.contains("item-delete")) return "Acción: eliminar este elemento tras confirmacion.";
  if (classes.contains("item-equip")) return "Acción: equipar o desequipar este elemento.";
  if (classes.contains("item-roll-damage") || classes.contains("roll-damage")) return "Acción: tirar daño.";
  if (classes.contains("roll-skill")) return "Acción: tirar esta habilidad.";
  if (classes.contains("roll-initiative")) return "Acción: tirar iniciativa.";
  if (classes.contains("roll-resistance")) return "Acción: tirar Resistencia Física.";
  if (classes.contains("use-don")) return "Acción: usar este don y gastar proezas si procede.";
  if (classes.contains("use-cargo-talent")) return "Acción: usar el talento del cargo.";
  if (classes.contains("create-item")) return "Acción: crear un nuevo elemento de este tipo.";
  if (classes.contains("skill-edit-toggle")) return "Acción: bloquear o desbloquear la edición de dados de habilidades.";
  if (classes.contains("vest-calibration-toggle")) return "Acción: bloquear o desbloquear la calibración de parches del chaleco en esta ficha.";
  if (classes.contains("fav-toggle")) return "Acción: marcar o desmarcar habilidad favorecida.";
  if (classes.contains("skill-die")) return "Acción: cambiar el numero de dados de la habilidad si la edición esta desbloqueada.";
  if (classes.contains("camc-attr-select")) return "Selector de atributo del personaje.";
  if (classes.contains("item-carry-location")) return "Selector de ubicacion de carga.";
  if (classes.contains("camc-sheet-img-button") || classes.contains("camc-img-button")) return "Acción: cambiar la imagen del actor o elemento.";
  if (classes.contains("camc-resource-card")) return "Recurso de la ficha con valor actual, maximo y controles.";
  if (classes.contains("camc-derived-mini")) return "Valor derivado calculado por el sistema.";
  if (classes.contains("camc-panel")) return "Panel de la hoja.";
  if (input) return "Campo editable de la hoja.";
  if (button) return "Botón de acción.";
  return "";
}

function findCamcDocumentForElement(element, itemId) {
  for (const app of Object.values(ui.windows ?? {})) {
    const root = app.element?.[0] ?? app.element;
    if (!(root instanceof HTMLElement) || !root.contains(element)) continue;
    if (itemId && app.actor?.items) return app.actor.items.get(itemId) ?? null;
    if (itemId && app.item?.id === itemId) return app.item;
    if (app.item) return app.item;
    if (app.actor) return app.actor;
  }
  return null;
}

function buildCamcItemHelp(doc) {
  if (!doc) return ["Fila de objeto: clic izquierdo para usar, tirar o abrir según el tipo."];
  const s = doc.system ?? {};
  const lines = [];
  const typeLabels = {
    arma: "Arma",
    armadura: "Protección",
    escudo: "Escudo",
    don: "Don",
    talento: "Talento",
    objeto: "Objeto",
    vehiculo: "Vehículo",
    regla: "Regla"
  };
  if (typeLabels[doc.type]) lines.push(typeLabels[doc.type]);
  if (doc.type === "don") {
    if (s.deidad) lines.push(`Deidad: ${escapeHtml(s.deidad)}`);
    if (s.coste_descripcion || s.coste_proezas) lines.push(`Coste: ${escapeHtml(s.coste_descripcion || `${s.coste_proezas} proezas`)}`);
  }
  if (doc.type === "talento" && s.cargo) lines.push(`Cargo: ${escapeHtml(s.cargo)}`);
  if (doc.type === "arma") {
    const damage = `${s.daño ?? ""}${s.dano_fijo ? `+${s.dano_fijo}` : ""}`.trim();
    if (s.categoria) lines.push(`Categoría: ${escapeHtml(s.categoria)}`);
    if (damage) lines.push(`Daño: ${escapeHtml(damage)}`);
  }
  if (["armadura", "escudo"].includes(doc.type)) {
    if (s.nivel !== undefined) lines.push(`Nivel ${escapeHtml(s.nivel)} · Penalización ${escapeHtml(s.penalización ?? 0)}`);
  }
  if (doc.type === "objeto") {
    if (s.tipo) lines.push(`Tipo: ${escapeHtml(s.tipo)}`);
    if (s.tamano) lines.push(`Carga: ${escapeHtml(CAMC.tamanos[s.tamano] ?? s.tamano)}`);
    if (s.tipo === "modificacion_moto") {
      lines.push("Modificación de moto: al equiparla se aplica automaticamente a la moto del personaje cuando modifica iniciativa, estructura, maniobrabilidad, ocupantes, dados de daño o alforjas.");
      if (String(doc.name).toLowerCase().includes("sidecar")) lines.push("Sidecar: permite una tercera modificación funcional.");
      if (String(doc.name).toLowerCase().includes("chasis ultrarreforzado")) lines.push("Condición: requiere Chasis reforzado instalado.");
    }
  }
  if (doc.type === "vehiculo") {
    if (s.tipo) lines.push(`Tipo: ${escapeHtml(s.tipo)}`);
    if (s.estructura) lines.push(`Estructura: ${escapeHtml(s.estructura.value ?? 0)} / ${escapeHtml(s.estructura.max ?? 0)}`);
  }
  for (const text of [s.efecto, s.descripcion, s.resumen, s.regla, s.notas]) {
    const clean = cleanText(text);
    if (clean && !lines.includes(clean)) lines.push(escapeHtml(clean));
  }
  return lines.length ? lines : ["Elemento de la ficha CAMC."];
}

function buildCamcFieldHelp(input) {
  if (!input) return [];
  const name = input.name ?? "";
  const value = input.value ?? "";
  if (name === "system.biografia.cargo") {
    const cargo = CAMC.cargos[value];
    if (!cargo) return [];
    const skills = (cargo.habilidades ?? []).map(key => CAMC.habilidades[key]?.label ?? key).join(", ");
    return [
      `Cargo: ${escapeHtml(cargo.label)}`,
      `Talento asociado: ${escapeHtml(cargo.talento ?? "Sin talento")}`,
      skills ? `Habilidades favorecidas: ${escapeHtml(skills)}` : escapeHtml(cargo.nota ?? "Escoge cuatro habilidades favorecidas.")
    ];
  }
  if (name === "system.biografia.deidad") {
    const deity = CAMC.dioses[value];
    if (!deity) return [];
    return [`Deidad: ${escapeHtml(deity.label)}`, `Virtud: ${escapeHtml(deity.virtud)}`];
  }
  if (name === "system.reglas.alforjas_extra") {
    return ["Alforjas extra: añaden 8 espacios a esta moto. No aumentan la carga que el personaje lleva a pie."];
  }
  if (name === "dificultad") {
    return ["Dificultad: objetivo numérico de la tirada. Si se deja sin dificultad, el chat muestra solo el total."];
  }
  if (name === "dificultadManual") {
    return ["Dificultad personalizada: sobrescribe la lista de dificultades si escribes un numero."];
  }
  if (name === "modificador") {
    return ["Modificador fijo: suma o resta directa al resultado final despues de tirar los dados."];
  }
  if (name === "dadosExtra") {
    return ["Dados extra: dados circunstanciales antes de aplicar el límite de dados del sistema."];
  }
  if (name === "proezaDados") {
    return ["Proezas para +D: gasta proezas para añadir dados a la tirada."];
  }
  if (name === "dadosSacrificados") {
    return ["Dados sacrificados: retira dados de la tirada para apuntar o afinar una acción cuando la regla lo permita."];
  }
  if (name === "aplicaSalud") {
    return ["Penalizador de Salud: aplica la penalización automática por heridas actuales."];
  }
  if (name === "desenfundar") {
    return ["Desenfundar o cambiar de arma: penalizador de -1D cuando se prepara o cambia el arma en este turno."];
  }
  if (input.classList?.contains("item-carry-location")) {
    const label = CAMC.ubicacionesCarga[value] ?? value;
    return [
      `Ubicación de carga: ${escapeHtml(label)}`,
      "Mochila/equipo encima cuenta contra el límite a pie. Alforjas cuenta contra la capacidad de la moto."
    ];
  }
  return [];
}

function showCamcContextMenu(event, lines) {
  $(".camc-context-menu").remove();
  const menu = $(`<div class="camc-context-menu" role="menu">${lines.map(line => `<div>${line}</div>`).join("")}</div>`);
  $("body").append(menu);
  const width = menu.outerWidth();
  const height = menu.outerHeight();
  const left = Math.min(event.clientX + 8, window.innerWidth - width - 8);
  const top = Math.min(event.clientY + 8, window.innerHeight - height - 8);
  menu.css({ left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` });
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function validateCamcCarryUpdate(item, changes, userId) {
  if (userId && game.user.id !== userId) return;
  const actor = item.parent;
  if (actor?.type !== "personaje") return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  if (flat["system.equipada"] === true && item.type === "objeto" && item.system?.tipo === "modificacion_moto") {
    const validation = validateMotoModEquip(actor, item);
    if (!validation.ok) {
      ui.notifications.warn(validation.message);
      return false;
    }
  }
  const relevant = ["system.carga.ubicacion", "system.carga.espacios", "system.cantidad", "system.tamano"]
    .some(path => Object.prototype.hasOwnProperty.call(flat, path));
  if (!relevant) return;

  const expanded = foundry.utils.expandObject(changes ?? {});
  const nextItem = foundry.utils.mergeObject(item.toObject(), expanded, { inplace: false });
  const nextLocation = nextItem.system?.carga?.ubicacion || "mochila";
  if (nextLocation === "comunidad") return;
  const items = actor.items.contents.map(entry => entry.id === item.id ? nextItem : entry);
  const load = computeCarryTotals(actor.system, items, getLinkedMountSync(actor.system));
  const block = nextLocation === "alforjas" ? load.alforjas : load.mochila;
  if (!block || block.value <= block.max) return;
  ui.notifications.warn(`${item.name} no cabe en ${CAMC.ubicacionesCarga[nextLocation]}: ${formatCarrySlots(block.value)} / ${formatCarrySlots(block.max)} espacios.`);
  return false;
}

async function syncCamcLinkedMountLoad(item, changes) {
  const actor = item.parent;
  if (actor?.type !== "personaje") return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  const relevant = ["system.carga.ubicacion", "system.carga.espacios", "system.cantidad", "system.tamano"]
    .some(path => Object.prototype.hasOwnProperty.call(flat, path));
  if (!relevant) return;
  const mount = getLinkedMountSync(actor.system);
  if (!mount) return;
  const load = computeCarryTotals(actor.system, actor.items.contents, mount);
  const value = load.alforjas.value;
  if (Number(mount.system?.reglas?.alforjas?.value ?? 0) !== value) {
    await mount.update({ "system.reglas.alforjas.value": value });
  }
}

async function syncCamcLinkedMountExtraSaddlebags(actor, changes) {
  if (actor?.type !== "personaje") return;
  const flat = foundry.utils.flattenObject(changes ?? {});
  if (!Object.prototype.hasOwnProperty.call(flat, "system.carga.alforjas_extra")) return;
  const mount = getLinkedMountSync(actor.system);
  if (!mount) return;
  const active = Boolean(flat["system.carga.alforjas_extra"]);
  if (Boolean(mount.system?.reglas?.alforjas_extra) !== active) {
    await mount.update({ "system.reglas.alforjas_extra": active });
  }
}
