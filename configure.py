"""Configure a public Google OAuth client ID. No client secret is used."""
from pathlib import Path
import argparse
import json
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('client_id', help='OAuth client of type Chrome Extension')
args = parser.parse_args()
if not re.fullmatch(r'[A-Za-z0-9._-]+\.apps\.googleusercontent\.com', args.client_id):
    parser.error('Expected the complete client ID ending in .apps.googleusercontent.com')
path = Path(__file__).resolve().parent / 'manifest.json'
manifest = json.loads(path.read_text())
manifest['oauth2'] = {'client_id': args.client_id, 'scopes': [
    'https://www.googleapis.com/auth/calendar.events.readonly',
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
]}
path.write_text(json.dumps(manifest, indent=2) + '\n')
print('Google OAuth client added to manifest.json. Run npm run package to build the store zip.')
