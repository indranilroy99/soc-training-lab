#!/usr/bin/env bash
cd "$(dirname "$0")"
NODE=$(command -v node 2>/dev/null || ls /usr/local/bin/node /usr/bin/node 2>/dev/null | head -1)
if [ -z "$NODE" ]; then echo "ERROR: node not found"; exit 1; fi
echo "Using node: $NODE"
$NODE fix-capstone.js
