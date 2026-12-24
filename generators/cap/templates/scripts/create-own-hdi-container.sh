#!/bin/bash

set -euo pipefail

profile="ownHDI"
shared_instance="<%= projectNameNormalized %>-db-service"
service_instance=""
cf_org=""
cf_space=""

usage() {
    cat <<'EOF'
Create a personal HDI container and set CAP bindings.

Usage:
    scripts/create-own-hdi-container.sh [service-instance] [--org <org>] [--space <space>]

    service-instance                   Name of your container
                                       (default: <%= projectNameNormalized %>-db-<your cf user>)

Options:
    --org <org>                        CF org to target (default: current cf target)
    --space <space>                    CF space to target (default: current cf target)
  -h, --help                         Show this help

Examples:
  scripts/create-own-hdi-container.sh
  scripts/create-own-hdi-container.sh <%= projectNameNormalized %>-db-jane-doe --org my-org --space dev
EOF
}

if [[ $# -gt 0 && "$1" != -* ]]; then
    service_instance="$1"
    shift
fi

while [[ $# -gt 0 ]]; do
    case "$1" in
        --org)
            if [[ $# -lt 2 ]]; then
                echo "Missing value for --org" >&2
                exit 1
            fi
            cf_org="$2"
            shift 2
            ;;
        --space)
            if [[ $# -lt 2 ]]; then
                echo "Missing value for --space" >&2
                exit 1
            fi
            cf_space="$2"
            shift 2
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "Unknown option: $1" >&2
            usage >&2
            exit 1
            ;;
    esac
done

if ! command -v cf >/dev/null 2>&1; then
    echo "Error: cf CLI is required but not found in PATH." >&2
    exit 1
fi

if ! command -v cds >/dev/null 2>&1; then
    echo "Warning: cds CLI not found in PATH. CAP bindings cannot be executed." >&2
fi

# The name mta.yaml deploys to. Deploying a local model there would change, and
# with --auto-undeploy drop, tables that everyone in the space uses.
if [[ "$service_instance" == "$shared_instance" ]]; then
    echo "Error: $shared_instance is the shared database of the deployed app." >&2
    echo "Pass another name, or none to use one with your cf user." >&2
    exit 1
fi

target_args=()
[[ -n "$cf_org" ]] && target_args+=(-o "$cf_org")
[[ -n "$cf_space" ]] && target_args+=(-s "$cf_space")

if [[ ${#target_args[@]} -gt 0 ]]; then
    echo "Targeting CF org/space..."
    target_info="$(cf target "${target_args[@]}")"
else
    echo "Using current CF target:"
    if ! target_info="$(cf target)"; then
        echo "$target_info" >&2
        echo "Error: no CF target set. Run 'cf login' or pass --org/--space." >&2
        exit 1
    fi
fi
echo "$target_info"

if [[ -z "$service_instance" ]]; then
    # user:   Jane.Doe@example.com  ->  jane-doe
    cf_user="$(sed -n 's/^user:[[:space:]]*//p' <<<"$target_info" | cut -d@ -f1 |
        tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9\n' '-' | sed 's/^-*//; s/-*$//')"
    if [[ -z "$cf_user" ]]; then
        echo "Error: could not read your user from 'cf target'. Pass a service instance name." >&2
        exit 1
    fi
    service_instance="<%= projectNameNormalized %>-db-$cf_user"
fi

echo
echo "Using configuration:"
echo "  HDI instance:      $service_instance"
echo "  CAP profile:       $profile"

echo
echo "Checking existing HDI instance..."
if cf service "$service_instance" >/dev/null 2>&1; then
    echo "Service instance already exists: $service_instance"
else
    echo "Creating service instance: $service_instance"
    cf create-service hana hdi-shared "$service_instance"
fi

echo
echo "Waiting for the HDI container to be available..."
deadline=$((SECONDS + 600))
while true; do
    status="$(cf service "$service_instance" | sed -n 's/^[[:space:]]*status:[[:space:]]*//p' | head -n 1)"
    case "$status" in
        *succeeded*)
            break
            ;;
        *failed*)
            echo "Error: the service instance is not usable, its status is: $status" >&2
            echo "See 'cf service $service_instance' for the reason." >&2
            exit 1
            ;;
    esac
    if [[ $SECONDS -ge $deadline ]]; then
        echo "Error: not ready after 10 minutes (status: ${status:-unknown})." >&2
        echo "Run this script again once 'cf service $service_instance' reports success." >&2
        exit 1
    fi
    sleep 5
done

if command -v cds >/dev/null 2>&1; then
    echo
    echo "Executing CAP bindings..."
    cds bind db --to "$service_instance" --for "$profile"
fi

echo
echo "Next steps:"
echo "  npm run deploy-ownHDI for deploying the db artifacts to your personal HDI container"
echo "  npm run ownHDI for running the CAP service with your personal HDI container"
