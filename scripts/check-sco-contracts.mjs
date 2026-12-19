// Standalone repro for SCO reports 98 and 99. See docs/sco-contracts.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Parser from "@apidevtools/swagger-parser";

function reference(file) {
  const html = readFileSync(file, "utf8");
  const line = html.match(/^\s*var spec = (.+)$/m)?.[1];
  assert.ok(line, "Could not find the published Swagger document in " + file);
  return JSON.parse(line.trim().replace(/;$/, ""));
}

// The parser can mutate its input. Keep the successive controls independent.
function validate(doc) {
  return Parser.validate(structuredClone(doc), {
    resolve: { external: false },
  });
}

async function inventory(doc) {
  for (const [path, model] of [
    ["/predictedinventories", "PredictedInventory"],
    ["/consolidatedinventories", "ConsolidatedInventory"],
  ]) {
    const pointer = "#/definitions/" + model;
    for (const suffix of ["", "/{invId}"]) {
      const route = path + suffix;
      const schema = doc.paths[route].get.responses["200"].schema;
      assert.equal(schema.items.$ref, pointer);
      console.log("GET", route, "200 items →", pointer);
    }
    assert.equal(doc.definitions[model], undefined);
    await assert.rejects(validate(doc), {
      message: new RegExp("Missing \\$ref pointer.*" + model),
    });
    // Placeholder for this control only. No inventory fields are inferred.
    doc.definitions[model] = { type: "object" };
  }
  await validate(doc);
  console.log(
    "#98 reproduced. Two temporary definitions let validation finish.",
  );
}

async function analysis(doc) {
  const body = doc.paths["/scenarioanalysis"].post.parameters.find(
    (p) => p.in === "body",
  );
  assert.equal(body.schema.$ref, "#/definitions/ScenarioWithContext");
  for (const [model, key] of [
    ["ScenarioWithContext", "uid"],
    ["ScenarioReport", ""],
    ["ImpactResultItem", ""],
  ]) {
    const schema = doc.definitions[model];
    const missing = schema.required.filter(
      (k) => !Object.hasOwn(schema.properties, k),
    );
    assert.deepEqual(missing, [key]);
    await assert.rejects(validate(doc), (error) => {
      assert.ok(
        error.message.includes(
          "Property '" + key + "' listed as required but does not exist",
        ),
      );
      assert.ok(
        error.message.includes(
          key
            ? "/paths/scenarioanalysis/post/parameters/body"
            : "/definitions/" + model,
        ),
      );
      return true;
    });
    console.log(model, "requires undeclared property", JSON.stringify(key));
    if (key) schema.properties.uid = { type: "string" };
    else {
      const rest = schema.required.filter((k) => k !== "");
      if (rest.length) schema.required = rest;
      else delete schema.required;
    }
  }
  await validate(doc);
  console.log(
    "#99 reproduced. The three diagnostic edits let validation finish.",
  );
}

const [, , report, file] = process.argv;
assert.ok(
  ["98", "99"].includes(report) && file,
  "Usage: node check-sco-contracts.mjs 98|99 reference.html",
);
await (report === "98" ? inventory : analysis)(reference(file));
