// Stands in for the Azure CLI in setup.test.js. It keeps pipelines and policies in
// the JSON file FAKE_AZ_STATE and branches in a real bare git repository. Like the
// real CLI, it parses --query as JMESPath and exits with 2 when the query is invalid.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import jmespath from "jmespath";

const stateFile = process.env.FAKE_AZ_STATE;
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));

const args = process.argv.slice(2);
const firstOption = args.findIndex((arg) => arg.startsWith("--"));
const command = args.slice(0, firstOption < 0 ? undefined : firstOption);
const options = {};
let option;
for (const arg of args.slice(command.length)) {
  if (arg.startsWith("--")) {
    option = arg.slice(2);
    options[option] = true;
  } else {
    // --defaults takes several values
    options[option] =
      options[option] === true ? arg : [options[option], arg].flat();
  }
}
state.calls.push({ command: command.join(" "), options });

const git = (...gitArgs) =>
  execFileSync("git", ["-C", state.gitDir, ...gitArgs], { encoding: "utf8" });

function stop(message, code = 1) {
  save();
  console.error(`ERROR: ${message}`);
  process.exit(code);
}

function save() {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

const POLICY_TYPES = {
  "approver-count": "fa4e907d-c16b-4a4c-9dfa-4906e5d171dd",
  build: "0609b952-1397-4640-95ec-e00a01b2c241",
  "merge-strategy": "fa4e907d-c16b-4a4c-9dfa-4916e5d171ab",
};

function createPolicy(kind) {
  if (state.failPolicy === kind) stop("TF401027: You need the permission");
  const policy = {
    id: 100 + state.policies.length,
    kind,
    branch: options.branch,
    type: { id: POLICY_TYPES[kind] },
    settings:
      kind === "build"
        ? { buildDefinitionId: Number(options["build-definition-id"]) }
        : {},
  };
  state.policies.push(policy);
  return policy;
}

const commands = {
  "extension list": () => [{ name: "azure-devops" }],
  "account show": () => ({}),
  "devops configure": () => null,
  "repos show": () => ({
    id: "repo-id",
    remoteUrl: state.gitDir,
    defaultBranch: state.defaultBranch,
  }),
  "repos update": () => {
    state.defaultBranch = `refs/heads/${options["default-branch"]}`;
    return {};
  },
  "repos ref list": () =>
    git("for-each-ref", "--format=%(refname) %(objectname)")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(" "))
      .map(([name, objectId]) => ({ name, objectId })),
  "repos ref create": () => {
    git("update-ref", options.name, options["object-id"]);
    return {};
  },
  "pipelines list": () => state.pipelines,
  "pipelines show": () =>
    state.pipelines.find(({ id }) => id === Number(options.id)),
  "pipelines create": () => {
    const pipeline = {
      id: 5,
      name: options.name,
      process: { type: 2, yamlFilename: options["yml-path"] },
    };
    state.pipelines.push(pipeline);
    return pipeline;
  },
  "repos policy list": () =>
    state.policies.filter(({ branch }) => branch === options.branch),
  "repos policy approver-count create": () => createPolicy("approver-count"),
  "repos policy build create": () => createPolicy("build"),
  "repos policy merge-strategy create": () => createPolicy("merge-strategy"),
};

const query = options.query;
if (query !== undefined) {
  try {
    jmespath.compile(query);
  } catch (error) {
    stop(
      `argument --query: invalid jmespath_type value: ${query} (${error.message})`,
      2,
    );
  }
}
const run = commands[command.join(" ")];
if (!run) stop(`'${command.join(" ")}' is not an az command`, 2);

let result = run();
save();
if (query !== undefined) result = jmespath.search(result, query);
if (options.output === "tsv") {
  for (const item of [result].flat()) {
    if (item === null || item === undefined) continue;
    console.log(
      typeof item === "object" ? Object.values(item).join("\t") : item,
    );
  }
}
