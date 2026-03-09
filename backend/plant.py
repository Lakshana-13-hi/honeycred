#!/usr/bin/env python3
"""
honeycred-plant — CLI to generate & plant fake credentials into config files
Usage:
  python plant.py generate --type api_key --label "prod-stripe"
  python plant.py plant --file .env --type db_password --label "prod-db"
  python plant.py list
"""

import argparse
import json
import os
import secrets
import sys
import time
import urllib.request
import urllib.error
from datetime import datetime, timedelta

API_URL = os.getenv("HONEYCRED_API", "http://localhost:8000")

TEMPLATES = {
    "dotenv": {
        "api_key":       "API_KEY={value}",
        "db_password":   "DB_PASSWORD={value}",
        "aws_access_key":"AWS_ACCESS_KEY_ID={value}",
        "aws_secret":    "AWS_SECRET_ACCESS_KEY={value}",
        "github_token":  "GITHUB_TOKEN={value}",
        "stripe_key":    "STRIPE_SECRET_KEY={value}",
    },
    "yaml": {
        "api_key":       "api_key: \"{value}\"",
        "db_password":   "password: \"{value}\"",
        "aws_access_key":"aws_access_key_id: \"{value}\"",
    },
    "json": {
        "api_key":       "\"api_key\": \"{value}\"",
        "db_password":   "\"db_password\": \"{value}\"",
    }
}

def api_post(path, payload):
    data = json.dumps(payload).encode()
    req = urllib.request.Request(
        f"{API_URL}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())

def api_get(path):
    with urllib.request.urlopen(f"{API_URL}{path}") as resp:
        return json.loads(resp.read())

def generate(args):
    payload = {
        "label": args.label,
        "cred_type": args.type,
        "webhook_url": args.webhook,
        "expires_in_days": args.expires,
    }
    cred = api_post("/api/credentials", payload)
    print(f"\n🍯 HoneyCred deployed!")
    print(f"   Label:   {cred['label']}")
    print(f"   Type:    {cred['cred_type']}")
    print(f"   Value:   {cred['fake_value']}")
    print(f"   Token:   {cred['tracking_token']}")
    print(f"   Trap URL: {API_URL}/trap/{cred['tracking_token']}")
    print(f"   Expires: {cred['expires_at']}")
    return cred

def plant(args):
    cred = generate(args)
    file_path = args.file

    # Detect format
    ext = os.path.splitext(file_path)[1].lower()
    fmt = "dotenv"
    if ext in (".yml", ".yaml"):
        fmt = "yaml"
    elif ext == ".json":
        fmt = "json"

    template = TEMPLATES.get(fmt, TEMPLATES["dotenv"]).get(
        args.type, f"{args.type.upper()}={{value}}"
    )
    line = template.format(value=cred["fake_value"])

    # Append to file (or create if not exists)
    with open(file_path, "a") as f:
        f.write(f"\n# HoneyCred trap — {cred['label']} — {cred['created_at']}\n")
        f.write(line + "\n")

    print(f"\n✅ Planted into {file_path}")
    print(f"   Line added: {line}")

def list_creds(args):
    creds = api_get("/api/credentials")
    if not creds:
        print("No credentials found.")
        return
    print(f"\n{'ID':8}  {'LABEL':25} {'TYPE':15} {'HITS':6} {'ACTIVE':8}")
    print("─" * 70)
    for c in creds:
        print(f"{c['id'][:8]}  {c['label']:25} {c['cred_type']:15} {c['trigger_count']:<6} {'✅' if c['is_active'] else '❌'}")

def alerts(args):
    data = api_get("/api/alerts?limit=20")
    if not data:
        print("No alerts yet. Traps are armed.")
        return
    print(f"\n{'TIME':20} {'IP':15} {'LABEL':20} {'GEO':20}")
    print("─" * 80)
    for a in data:
        t = a['triggered_at'][:19]
        print(f"{t:20} {a['ip_address']:15} {a['label']:20} {a['geo_city']}, {a['geo_country']}")

def main():
    parser = argparse.ArgumentParser(prog="honeycred", description="🍯 HoneyCred CLI")
    sub = parser.add_subparsers(dest="cmd")

    gen = sub.add_parser("generate", help="Generate a fake credential")
    gen.add_argument("--label", required=True)
    gen.add_argument("--type", default="api_key", choices=["api_key","aws_access_key","aws_secret","db_password","github_token","stripe_key"])
    gen.add_argument("--webhook", default=None)
    gen.add_argument("--expires", type=int, default=30)
    gen.set_defaults(func=generate)

    pl = sub.add_parser("plant", help="Plant a fake credential into a config file")
    pl.add_argument("--file", required=True)
    pl.add_argument("--label", required=True)
    pl.add_argument("--type", default="api_key", choices=["api_key","aws_access_key","aws_secret","db_password","github_token","stripe_key"])
    pl.add_argument("--webhook", default=None)
    pl.add_argument("--expires", type=int, default=30)
    pl.set_defaults(func=plant)

    ls = sub.add_parser("list", help="List all credentials")
    ls.set_defaults(func=list_creds)

    al = sub.add_parser("alerts", help="Show recent alerts")
    al.set_defaults(func=alerts)

    args = parser.parse_args()
    if not hasattr(args, "func"):
        parser.print_help()
        sys.exit(1)

    args.func(args)

if __name__ == "__main__":
    main()
