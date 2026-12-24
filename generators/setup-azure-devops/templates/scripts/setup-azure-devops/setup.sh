#!/bin/bash

###############################################################################
# Azure DevOps Setup Script
# 
# This script configures branch policies and creates a pipeline for your
# Azure DevOps repository.
#
# Prerequisites:
# - Azure CLI installed and authenticated (run 'az login --allow-no-subscriptions')
# - Azure DevOps extension installed (az extension add --name azure-devops)
# - Appropriate permissions in Azure DevOps project
# - Repository already created with main branch
#
# Usage:
#   1. Configure azure-devops.env with your values
#   2. Run: bash setup.sh
###############################################################################

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SCRIPT_DIR}/azure-devops.env"

# The settings that azure-devops.env has to contain
CONFIG_KEYS=(
    AZURE_DEVOPS_ORG_URL AZURE_PROJECT_NAME REPO_NAME
    MAIN_BRANCH DEV_BRANCH SET_DEVELOPMENT_BRANCH_AS_DEFAULT
    MIN_REVIEWERS MAIN_RESET_ON_SOURCE_PUSH
    MAIN_ALLOW_NO_FAST_FORWARD MAIN_ALLOW_SQUASH_MERGE MAIN_ALLOW_REBASE MAIN_ALLOW_REBASE_MERGE
    DEV_ALLOW_NO_FAST_FORWARD DEV_ALLOW_SQUASH_MERGE DEV_ALLOW_REBASE DEV_ALLOW_REBASE_MERGE
    PIPELINE_NAME PIPELINE_YAML_PATH
)

# Azure DevOps policy types. The IDs are the same in every organization, the display names are not.
POLICY_TYPE_APPROVER_COUNT="fa4e907d-c16b-4a4c-9dfa-4906e5d171dd"
POLICY_TYPE_BUILD="0609b952-1397-4640-95ec-e00a01b2c241"
POLICY_TYPE_MERGE_STRATEGY="fa4e907d-c16b-4a4c-9dfa-4916e5d171ab"

###############################################################################
# Functions
###############################################################################

log_info() {
    echo -e "${BLUE}ℹ${NC} $1"
}

log_success() {
    echo -e "${GREEN}✓${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

log_error() {
    echo -e "${RED}✗${NC} $1"
}

fail() {
    log_error "$1"
    exit 1
}

# Quotes a value as a JMESPath string for --query
jmespath_string() {
    local quote="'"
    printf "'%s'" "${1//$quote/\\$quote}"
}

# Percent-encodes a value for use in a URL
url_encode() {
    local LC_ALL=C
    local text=$1 char i
    for ((i = 0; i < ${#text}; i++)); do
        char="${text:i:1}"
        case "${char}" in
            [a-zA-Z0-9._~-]) printf '%s' "${char}" ;;
            *) printf '%%%02X' "$(($(printf '%d' "'${char}") & 255))" ;;
        esac
    done
}

check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check if Azure CLI is installed
    if ! command -v az &> /dev/null; then
        log_error "Azure CLI is not installed. Please install it first."
        echo "  Visit: https://docs.microsoft.com/cli/azure/install-azure-cli"
        exit 1
    fi
    log_success "Azure CLI found"
    
    # Check if Azure DevOps extension is installed
    if ! az extension list --output tsv | grep -q "azure-devops"; then
        log_warning "Azure DevOps extension not found. Installing..."
        az extension add --name azure-devops
        log_success "Azure DevOps extension installed"
    else
        log_success "Azure DevOps extension found"
    fi
    
    # Check if logged in
    if ! az account show &> /dev/null; then
        log_error "Not logged in to Azure. Please run 'az login --allow-no-subscriptions' first."
        exit 1
    fi
    log_success "Authenticated to Azure"
}

# Reads the KEY=value lines of azure-devops.env. The file is not sourced, because that
# would run commands in its values, such as $(...) in a pipeline name.
read_config() {
    local line key value
    local entry='^[[:space:]]*([A-Z_]+)=(.*)$'
    local double_quoted='^"(.*)"[[:space:]]*(#.*)?$'
    local single_quoted="^'(.*)'[[:space:]]*(#.*)?\$"
    
    while IFS= read -r line || [ -n "${line}" ]; do
        line="${line%$'\r'}"
        if [[ "${line}" =~ ^[[:space:]]*(#|$) ]]; then
            continue
        fi
        if ! [[ "${line}" =~ ${entry} ]]; then
            fail "Cannot read this line in ${ENV_FILE}, expected KEY=value: ${line}"
        fi
        key="${BASH_REMATCH[1]}"
        value="${BASH_REMATCH[2]}"
        
        if [[ "${value}" =~ ${double_quoted} ]] || [[ "${value}" =~ ${single_quoted} ]]; then
            value="${BASH_REMATCH[1]}"
        else
            # Without quotes, drop a trailing comment and trailing spaces
            value="${value%%[[:space:]]#*}"
            value="${value%"${value##*[![:space:]]}"}"
        fi
        
        if [[ " ${CONFIG_KEYS[*]} " == *" ${key} "* ]]; then
            printf -v "${key}" '%s' "${value}"
        else
            log_warning "Ignoring unknown setting ${key} in ${ENV_FILE}"
        fi
    done < "${ENV_FILE}"
}

load_config() {
    log_info "Loading configuration from ${ENV_FILE}..."
    
    if [ ! -f "${ENV_FILE}" ]; then
        log_error "Configuration file not found: ${ENV_FILE}"
        log_error "Please create azure-devops.env from the template and configure it."
        exit 1
    fi
    
    read_config
    
    # Validate required variables
    local key
    for key in "${CONFIG_KEYS[@]}"; do
        if [ -z "${!key}" ]; then
            fail "${key} is not set in ${ENV_FILE}"
        fi
    done
    
    log_success "Configuration loaded successfully"
    log_info "  Organization: ${AZURE_DEVOPS_ORG_URL}"
    log_info "  Project: ${AZURE_PROJECT_NAME}"
    log_info "  Repository: ${REPO_NAME}"
}

configure_azure_devops_defaults() {
    log_info "Configuring Azure DevOps CLI defaults..."
    az devops configure --defaults organization="${AZURE_DEVOPS_ORG_URL}" project="${AZURE_PROJECT_NAME}"
    log_success "Defaults configured"
}

get_repo_id() {
    log_info "Getting repository ID..."
    REPO_ID=$(az repos show --repository "${REPO_NAME}" --query id --output tsv)
    if [ -z "${REPO_ID}" ]; then
        log_error "Failed to get repository ID. Does the repository '${REPO_NAME}' exist?"
        exit 1
    fi
    log_success "Repository ID: ${REPO_ID}"
    
    REPO_URL=$(az repos show --repository "${REPO_NAME}" --query remoteUrl --output tsv)
}

# Prints the commit a branch points to, or nothing if the branch does not exist
get_branch_commit() {
    az repos ref list --repository "${REPO_NAME}" \
        --query "[?name==$(jmespath_string "refs/heads/$1")].objectId" --output tsv
}

check_main_branch_exists() {
    log_info "Checking if '${MAIN_BRANCH}' branch exists..."
    
    MAIN_COMMIT=$(get_branch_commit "${MAIN_BRANCH}")
    if [ -z "${MAIN_COMMIT}" ]; then
        log_warning "The '${MAIN_BRANCH}' branch does not exist in the repository."
        log_info "This usually means the repository is empty with no initial commit."
        echo ""
        
        # Ask user if they want to create initial commit
        read -p "$(echo -e ${BLUE}?${NC}) Would you like to create an initial commit automatically? (y/n): " -n 1 -r || REPLY=""
        echo ""
        
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            create_initial_commit
        else
            echo ""
            log_info "To manually create an initial commit:"
            echo "  1. Clone the repository: git clone ${REPO_URL}"
            echo "  2. Create an initial commit:"
            echo "       echo '# ${REPO_NAME}' > README.md"
            echo "       git add README.md"
            echo "       git commit -m 'Initial commit'"
            echo "       git push -u origin HEAD:refs/heads/${MAIN_BRANCH}"
            echo "  3. Run this setup script again"
            echo ""
            exit 1
        fi
    else
        log_success "'${MAIN_BRANCH}' branch exists"
    fi
}

create_initial_commit() {
    log_info "Creating initial commit..."
    
    # Check if git is installed
    if ! command -v git &> /dev/null; then
        log_error "Git is not installed. Cannot create initial commit automatically."
        exit 1
    fi
    
    # Create a temporary directory
    TEMP_DIR=$(mktemp -d)
    log_info "Using temporary directory: ${TEMP_DIR}"
    
    # Clone the empty repository
    log_info "Cloning repository..."
    if ! git clone "${REPO_URL}" "${TEMP_DIR}/repo"; then
        log_error "Failed to clone repository. Please check your credentials and permissions."
        rm -rf "${TEMP_DIR}"
        exit 1
    fi
    
    cd "${TEMP_DIR}/repo"
    
    # Configure git user if not set
    if [ -z "$(git config user.email)" ]; then
        git config user.email "azure-devops-setup@example.com"
        git config user.name "Azure DevOps Setup Script"
    fi
    
    # Create README.md
    log_info "Creating README.md..."
    cat > README.md << EOF
# ${REPO_NAME}

This repository was initialized automatically by the Azure DevOps setup script.

## Getting Started

Add your project documentation here.
EOF
    
    # Commit and push
    log_info "Committing and pushing to '${MAIN_BRANCH}'..."
    git add README.md
    git commit -m "Initial commit"
    # The local branch is named after git's init.defaultBranch, not after MAIN_BRANCH
    git push -u origin "HEAD:refs/heads/${MAIN_BRANCH}"
    
    # Clean up
    cd - > /dev/null
    rm -rf "${TEMP_DIR}"
    
    log_success "Initial commit created and pushed to '${MAIN_BRANCH}'"
}

ensure_branch_exists() {
    local branch_name=$1
    log_info "Checking if branch '${branch_name}' exists..."
    
    local commit
    commit=$(get_branch_commit "${branch_name}")
    if [ -n "${commit}" ]; then
        log_success "Branch '${branch_name}' exists"
    else
        log_warning "Branch '${branch_name}' does not exist"
        log_info "Creating branch '${branch_name}' from '${MAIN_BRANCH}'..."
        
        # Get the commit SHA of the main branch
        MAIN_COMMIT=$(get_branch_commit "${MAIN_BRANCH}")
        
        if [ -z "${MAIN_COMMIT}" ]; then
            log_error "Failed to get commit SHA for '${MAIN_BRANCH}' branch"
            exit 1
        fi
        
        az repos ref create --name "refs/heads/${branch_name}" --repository "${REPO_NAME}" --object-id "${MAIN_COMMIT}"
        log_success "Branch '${branch_name}' created"
    fi
}

set_default_branch() {
    if [ "${SET_DEVELOPMENT_BRANCH_AS_DEFAULT}" = true ]; then
        log_info "Setting '${DEV_BRANCH}' as the default branch..."
        az repos update --repository "${REPO_NAME}" --default-branch "${DEV_BRANCH}"
        DEFAULT_BRANCH="${DEV_BRANCH}"
        log_success "'${DEV_BRANCH}' is now the default branch"
    else 
        DEFAULT_BRANCH=$(az repos show --repository "${REPO_NAME}" --query defaultBranch --output tsv)
        DEFAULT_BRANCH="${DEFAULT_BRANCH#refs/heads/}"
        log_info "Keeping '${DEFAULT_BRANCH}' as the default branch"
    fi
}

# Creates a blocking branch policy, unless the branch already has one of that type.
#   ensure_policy LABEL BRANCH TYPE_ID CONDITION COMMAND [OPTION...]
# CONDITION narrows down the existing policies in JMESPath and can be empty. COMMAND is the
# subcommand of 'az repos policy' that creates the policy, and OPTION its own options.
ensure_policy() {
    local label=$1 branch=$2 type_id=$3 condition=$4 command=$5
    shift 5
    log_info "  Setting ${label} policy..."
    
    local existing
    existing=$(az repos policy list --repository-id "${REPO_ID}" --branch "${branch}" \
        --query "[?type.id=='${type_id}'${condition}].id | [0]" --output tsv) \
        || fail "Could not read the policies of '${branch}'. See the error above."
    
    if [ -n "${existing}" ]; then
        log_warning "The ${label} policy already exists for '${branch}' (Policy ID: ${existing}) and stays as it is"
        return
    fi
    
    az repos policy "${command}" create \
        --blocking true \
        --enabled true \
        --branch "${branch}" \
        --repository-id "${REPO_ID}" \
        "$@" \
        --output none \
        || fail "Could not create the ${label} policy for '${branch}'. See the error above. After fixing it, run this script again."
    log_success "  Created the ${label} policy"
}

ensure_build_policy() {
    local branch=$1
    # JMESPath needs backticks around a number
    ensure_policy "build validation" "${branch}" "${POLICY_TYPE_BUILD}" \
        " && settings.buildDefinitionId==\`${BUILD_DEFINITION_ID}\`" build \
        --manual-queue-only false \
        --queue-on-source-update-only true \
        --valid-duration 0 \
        --build-definition-id "${BUILD_DEFINITION_ID}" \
        --display-name "PR Build Validation - ${branch}"
}

configure_main_branch_policies() {
    log_info "Configuring branch policies for '${MAIN_BRANCH}'..."
    
    if [ "${MIN_REVIEWERS}" = 0 ]; then
        log_info "  MIN_REVIEWERS is 0, so no approval is required"
    else
        ensure_policy "minimum reviewers" "${MAIN_BRANCH}" "${POLICY_TYPE_APPROVER_COUNT}" "" approver-count \
            --creator-vote-counts false \
            --allow-downvotes false \
            --reset-on-source-push "${MAIN_RESET_ON_SOURCE_PUSH}" \
            --minimum-approver-count "${MIN_REVIEWERS}"
    fi
    
    ensure_build_policy "${MAIN_BRANCH}"
    
    ensure_policy "merge type" "${MAIN_BRANCH}" "${POLICY_TYPE_MERGE_STRATEGY}" "" merge-strategy \
        --allow-no-fast-forward "${MAIN_ALLOW_NO_FAST_FORWARD}" \
        --allow-rebase "${MAIN_ALLOW_REBASE}" \
        --allow-rebase-merge "${MAIN_ALLOW_REBASE_MERGE}" \
        --allow-squash "${MAIN_ALLOW_SQUASH_MERGE}"
    
    log_success "Main branch policies configured"
}

configure_dev_branch_policies() {
    log_info "Configuring branch policies for '${DEV_BRANCH}'..."
    
    ensure_build_policy "${DEV_BRANCH}"
    
    ensure_policy "merge type" "${DEV_BRANCH}" "${POLICY_TYPE_MERGE_STRATEGY}" "" merge-strategy \
        --allow-no-fast-forward "${DEV_ALLOW_NO_FAST_FORWARD}" \
        --allow-rebase "${DEV_ALLOW_REBASE}" \
        --allow-rebase-merge "${DEV_ALLOW_REBASE_MERGE}" \
        --allow-squash "${DEV_ALLOW_SQUASH_MERGE}"
    
    log_success "Development branch policies configured"
}

# The build validation policy blocks every pull request while the pipeline points to a
# file that does not exist, so stop before creating the pipeline.
check_pipeline_file() {
    local root
    root=$(git -C "${SCRIPT_DIR}" rev-parse --show-toplevel 2>/dev/null) || root="${SCRIPT_DIR}/../.."
    
    if [ ! -f "${root}/${PIPELINE_YAML_PATH#/}" ]; then
        log_error "Pipeline file not found: ${PIPELINE_YAML_PATH#/} (looked in ${root})"
        log_error "Without it, the build validation policy would block every pull request."
        fail "Add the file, or correct PIPELINE_YAML_PATH in ${ENV_FILE}. The path starts at the root of the repository."
    fi
}

create_or_get_pipeline() {
    log_info "Setting up pipeline '${PIPELINE_NAME}'..."
    
    # Check if pipeline already exists
    BUILD_DEFINITION_ID=$(az pipelines list \
        --query "[?name==$(jmespath_string "${PIPELINE_NAME}")].id | [0]" --output tsv)
    if [ -n "${BUILD_DEFINITION_ID}" ]; then
        log_warning "Pipeline '${PIPELINE_NAME}' already exists. Using existing pipeline."
        log_info "  Pipeline ID: ${BUILD_DEFINITION_ID}"
        
        # Empty for a classic pipeline, which has no YAML file
        local current_path
        current_path=$(az pipelines show --id "${BUILD_DEFINITION_ID}" --query process.yamlFilename --output tsv)
        if [ -n "${current_path}" ] && [ "${current_path#/}" != "${PIPELINE_YAML_PATH#/}" ]; then
            log_error "The pipeline uses '${current_path}', but PIPELINE_YAML_PATH is '${PIPELINE_YAML_PATH}'."
            log_error "To change the pipeline, run: az pipelines update --id ${BUILD_DEFINITION_ID} --yml-path '${PIPELINE_YAML_PATH}'"
            fail "To keep it, set PIPELINE_YAML_PATH in ${ENV_FILE}. Then run this script again."
        fi
        if [ -n "${current_path}" ]; then
            check_pipeline_file
        fi
    else
        check_pipeline_file
        
        # Create pipeline (tfsgit = Azure Repos Git)
        log_info "Creating pipeline..."
        BUILD_DEFINITION_ID=$(az pipelines create \
            --name "${PIPELINE_NAME}" \
            --repository "${REPO_NAME}" \
            --repository-type tfsgit \
            --branch "${MAIN_BRANCH}" \
            --yml-path "${PIPELINE_YAML_PATH}" \
            --skip-first-run \
            --query id \
            --output tsv)
        
        if [ -z "${BUILD_DEFINITION_ID}" ]; then
            fail "Failed to get pipeline ID"
        fi
        log_success "Pipeline '${PIPELINE_NAME}' created"
        log_info "  Pipeline ID: ${BUILD_DEFINITION_ID}"
    fi
}

###############################################################################
# Main execution
###############################################################################

main() {
    echo ""
    echo "╔════════════════════════════════════════════════════════════════╗"
    echo "║          Azure DevOps Repository Setup Script                 ║"
    echo "╚════════════════════════════════════════════════════════════════╝"
    echo ""
    
    check_prerequisites
    load_config
    configure_azure_devops_defaults
    get_repo_id
    check_main_branch_exists
    
    # Ensure development branch exists
    ensure_branch_exists "${DEV_BRANCH}"
    
    # Set default branch
    set_default_branch
    
    # Create or get pipeline (needed for build validation policies)
    create_or_get_pipeline
    
    # Configure branch policies (including build validation)
    configure_main_branch_policies
    configure_dev_branch_policies
    
    echo ""
    log_success "Azure DevOps setup completed successfully!"
    echo ""
    echo "Summary:"
    echo "  • Default branch: ${DEFAULT_BRANCH}"
    echo "  • Main branch policies: Min ${MIN_REVIEWERS} reviewer(s), build validation, merge restrictions"
    echo "  • Development branch policies: Build validation, merge restrictions"
    echo "  • Pipeline: ${PIPELINE_NAME} (ID: ${BUILD_DEFINITION_ID})"
    echo ""
    
    local project_url policies_url
    project_url="${AZURE_DEVOPS_ORG_URL}/$(url_encode "${AZURE_PROJECT_NAME}")"
    policies_url="${project_url}/_settings/repositories?repo=${REPO_ID}&_a=policiesMid&refs="
    echo "Links:"
    echo "  • Pipeline: ${project_url}/_build?definitionId=${BUILD_DEFINITION_ID}"
    echo "  • Main branch policies: ${policies_url}$(url_encode "refs/heads/${MAIN_BRANCH}")"
    echo "  • Dev branch policies: ${policies_url}$(url_encode "refs/heads/${DEV_BRANCH}")"
    echo ""
    log_info "Next steps:"
    echo "  1. Review the policies in Azure DevOps portal"
    echo "  2. Configure additional settings as needed"
    echo "  3. Start pushing your code and creating pull requests"
    echo ""
}

# Run main function
main "$@"
