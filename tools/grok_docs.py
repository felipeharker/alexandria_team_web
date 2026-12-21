"""Brings the Grok documents into the hub from alexandria_management.

    python tools/grok_docs.py

Run it after a Grok document is added or changed. It reads user_docs/grok in the
alexandria_management repo beside this one (or ALEXANDRIA_MANAGEMENT) and writes:

- public/grok/: each document's PDF, the picture guides' PNGs, the presentation's PDF and the instruction template.
- src/content/docs/grok/*.mdx, all but index.mdx: one page per document. A policy or a
  standard is its Markdown as a hub page; a guide is its picture; the template is its text
  to copy. A presentation is its PDF only, with no page. Edit them in alexandria_management, never here.

The Grok page itself, src/content/docs/grok/index.mdx, is written by hand: a new document
is a row there, and an entry in DOCS below.

Only user_docs/grok is read. Nothing from alexandria_management's forms/ (the responses hold
names) or its other folders comes here: this repository is public.
"""
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HUB = os.path.dirname(HERE)
SOURCE = os.path.join(
	os.environ.get('ALEXANDRIA_MANAGEMENT') or os.path.join(os.path.dirname(HUB), 'alexandria_management'),
	'user_docs', 'grok')
PUBLIC = os.path.join(HUB, 'public', 'grok')
PAGES = os.path.join(HUB, 'src', 'content', 'docs', 'grok')

# kind, the page's address under /grok/, the source under user_docs/grok (no extension), the page's description,
# and for a guide, what its picture shows (for a screen reader and the search)
DOCS = [
	('guide', 'shared-bots', 'guides/grok_shared_bots/grok_shared_bots',
		'How to share a Grok bot with the team, and how to add a team bot to your list.',
		'Shared bots. A: share your bot with the team. Open the bot’s chat, click Private at the top right, open the menu under Who has access, and pick Aria Signs for everyone or People you invite. B: add a team bot to your list. Click the plus above your bot list, click Browse Team Bots, and pick the bot.'),
	('guide', 'usage-limits', 'guides/grok_usage_limits/grok_usage_limits',
		'How to make your weekly Grok usage last.',
		'Make your Grok week last: the rules for using less of your weekly Grok usage, with good and bad examples.'),
	('presentation', 'grok-at-aria', 'presentations/grok_at_aria',
		'The slides from the Grok users meeting, December 2026.', ''),
	('document', 'network-drive-access', 'policies/policy_01_network_drive_access',
		'Policy 01. What Grok bots may and may not do on the network drives.', ''),
	('document', 'shared-bot-standards', 'standards/standard_01_shared_bot_names_and_instructions',
		'Standard 01. How to name a shared bot and write its instructions.', ''),
	('template', 'instruction-template', 'bot_instructions/shared_bot_instruction_template',
		'The six parts of a shared bot’s instructions, blank, to copy and fill in.', ''),
]

NOTE = '{/* Written by tools/grok_docs.py from alexandria_management/user_docs/grok. Edit it there, never here. */}'
BUTTON = "import { LinkButton } from '@astrojs/starlight/components';"


def front(title, description):
	return '---\ntitle: %s\ndescription: %s\ntableOfContents: false\n---\n' % (quote(title), quote(description))


def quote(text):
	return '"' + text.replace('\\', '\\\\').replace('"', '\\"') + '"'


def escape(line):
	"""Markdown as MDX: a < or a { outside code would be read as a tag or an expression."""
	parts = re.split(r'(`[^`]*`)', line)
	return ''.join(p if p.startswith('`') else p.replace('{', '&#123;').replace('<', '&lt;') for p in parts)


def body(lines):
	out, fenced = [], False
	for line in lines:
		if line.startswith('```'):
			fenced = not fenced
			out.append(line)
		else:
			out.append(line if fenced else escape(line))
	return '\n'.join(out).strip() + '\n'


def write(slug, text):
	with open(os.path.join(PAGES, slug + '.mdx'), 'w', encoding='utf-8', newline='\n') as f:
		f.write(text)


def main():
	if not os.path.isdir(SOURCE):
		sys.exit('Not found: %s. Put alexandria_management beside this repository, or set ALEXANDRIA_MANAGEMENT.' % SOURCE)
	os.makedirs(PUBLIC, exist_ok=True)
	os.makedirs(PAGES, exist_ok=True)
	for kind, slug, source, description, alt in DOCS:
		path = os.path.join(SOURCE, *source.split('/'))
		name = os.path.basename(source)
		if kind == 'presentation':  # its PDF only, linked straight from the Grok page and Downloads: no page of its own
			shutil.copyfile(path + '.pdf', os.path.join(PUBLIC, name + '.pdf'))
			continue
		if kind == 'template':
			shutil.copyfile(path + '.txt', os.path.join(PUBLIC, name + '.txt'))
			text = open(path + '.txt', encoding='utf-8').read().strip()
			write(slug, '\n'.join([
				front('Shared Bot Instruction Template', description), BUTTON, '', NOTE, '',
				'<LinkButton href="/grok/%s.txt" icon="download" iconPlacement="start">Download as Text</LinkButton>' % name, '',
				'```text', text, '```', '']))
			continue
		shutil.copyfile(path + '.pdf', os.path.join(PUBLIC, name + '.pdf'))
		button = '<LinkButton href="/grok/%s.pdf" icon="document" iconPlacement="start">Open the PDF</LinkButton>' % name
		if kind == 'guide':
			shutil.copyfile(path + '.png', os.path.join(PUBLIC, name + '.png'))
			page = open(os.path.join(os.path.dirname(path), 'src', 'guide.html'), encoding='utf-8').read()
			title = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S).group(1).strip()
			write(slug, '\n'.join([
				front(title, description), BUTTON, '', NOTE, '', button, '',
				'<a class="ax-doc-page not-content" href="/grok/%s.pdf"><img src="/grok/%s.png" alt=%s width="1632" height="2112" /></a>'
				% (name, name, quote(alt)), '']))
			continue
		lines = open(path + '.md', encoding='utf-8').read().splitlines()
		title = lines[0][2:].strip()
		rest = [l for l in lines[1:]]
		while rest and not rest[0].strip():
			rest.pop(0)
		meta = [part.strip() for part in rest.pop(0).split(' · ')]  # Policy 01 · Applies to … · Updated 2026-12-05
		label = '%s · %s' % (meta[0], meta[-1])  # its number and date, as a label beside the button
		write(slug, '\n'.join([
			front(title, description), BUTTON, '', NOTE, '',
			'<div class="ax-doc-head not-content">', button, '<span>%s</span>' % escape(label), '</div>', '', body(rest)]))
		print('  %s: %s' % (slug, label))
	print('Wrote %d pages to src/content/docs/grok and their files to public/grok.' % sum(kind != 'presentation' for kind, *_ in DOCS))


if __name__ == '__main__':
	main()
