import os from 'node:os'
import { generateWAMessageFromContent, proto } from '@whiskeysockets/baileys'
import { sendBanner } from '../utils.js'

// ---------------------------------------------------------------- small-caps text
const SMALL = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ',
  n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ'
}

const sc = (str) =>
  [...String(str).toLowerCase()]
    .map((ch) => SMALL[ch] ?? ch)
    .join('')

// ---------------------------------------------------------------- menu sections
const MAIN = [
  { title: 'main', names: 'menu links ping alive time owner'.split(' ') },
  { title: 'music and video', names: 'play song spotify video ytmp4 yts tiktok tiktokaudio tubidy tubidymusic fetch'.split(' ') },
  { title: 'ai', names: 'gpt gemini claude deepseek copilot blackbox islamai texttoimage'.split(' ') },
  { title: 'group members', names: 'add kick kickall promote demote dismissall admins tagadmins tagall hidetag requestlist acceptall rejectall joinapproval'.split(' ') },
  { title: 'group settings', names: 'groupinfo setname setdesc setpp link revoke lock unlock mute unmute disappear delete poll welcome goodbye autosreact join leave'.split(' ') },
  { title: 'group protection', names: 'antilink antistatus antisticker antitag jail unjail checkbotadmin'.split(' ') },
  { title: 'status', names: 'poststatus gcstatus gstatus2 setstatus setstatusemoji statusreply statusdl getstatus statuslist allowstatus blockstatus autoviewstatus autolikestatus autolike'.split(' ') },
  { title: 'automation', names: 'alwaysonline autotyping autorecording autoread creact setreact reactlist'.split(' ') },
  { title: 'privacy', names: 'antidelete antionce vv vv2 anticall block unblock'.split(' ') },
  { title: 'channels', names: 'follow unfollow channelban'.split(' ') },
  { title: 'bot settings', names: 'settings mode setprefix setbotname setbotimage setbotpp setmyname setbio setownername setownernumber botidentity addsudo removesudo listsudo restart logout release'.split(' ') },
  { title: 'owner tools', names: 'broadcast send report stats count listgroups gcban checkban sim'.split(' ') },
  { title: 'search and info', names: 'weather wiki define translate crypto currency country github npm ip screenshot qr shorten dog cat meme advice'.split(' ') },
  { title: 'text and tools', names: 'calc say id fancy upper lower reverse upside mock morse binary debinary b64 unb64 convert wordcount password age bmi'.split(' ') },
  { title: 'fun and games', names: '8ball dice flip rps slot choose truth dare wyr riddle quote joke fact compliment roast pickup ship hug pat slap rate luck iq'.split(' ') },
  { title: 'pranks', names: 'hack kill nuke trace virus'.split(' ') },
]

const EXTRA_ORDER = [
  'General', 'Status', 'Fun', 'Pranks', 'Text', 'Info',
  'Download', 'Tools'
]

const PLATFORMS = {
  linux: '𝙇𝙄𝙉𝙐𝙓',
  win32: '𝙒𝙄𝙉𝘿𝙊𝙒𝙎',
  darwin: '𝙈𝘼𝘾',
  android: '𝘼𝙉𝘿𝙍𝙊𝙄𝘿'
}

const GROUP_URL = 'https://chat.whatsapp.com/LpHONqMdieVAqj42x2mIKi'
const CHANNEL_URL = 'https://whatsapp.com/channel/0029VbBwDHQG8l5I2Tjvv51G'

// ---------------------------------------------------------------- sections builder
function buildSections(commands) {
  const unique = [...new Set(commands.values())]
  const shown = new Set()

  const sections = MAIN.map((s) => {
    const names = s.names.filter((n) => commands.has(n))
    names.forEach((n) => shown.add(commands.get(n)))

    return {
      title: s.title,
      cats: s.cats ?? [],
      names
    }
  })

  const leftovers = unique
    .filter((c) => !shown.has(c))
    .sort((a, b) => a.name.localeCompare(b.name))

  const extras = new Map()

  for (const c of leftovers) {
    const cat = c.category ?? 'General'
    const home = sections.find((s) => s.cats.includes(cat))

    if (home) {
      home.names.push(c.name)
    } else {
      if (!extras.has(cat)) extras.set(cat, [])
      extras.get(cat).push(c.name)
    }
  }

  const rest = [...extras.keys()].sort((a, b) => {
    const ia = EXTRA_ORDER.indexOf(a)
    const ib = EXTRA_ORDER.indexOf(b)

    return (
      (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) ||
      a.localeCompare(b)
    )
  })

  for (const cat of rest) {
    sections.push({
      title: cat.toLowerCase(),
      names: extras.get(cat)
    })
  }

  return sections.filter((s) => s.names.length)
}

// ---------------------------------------------------------------- section text
const sectionText = ({ title, names }) =>
  `╭─⧼ \`${sc(title)}\` ⧽─┈≽\n` +
  names
    .map((n, i) =>
      `*│✾${i === names.length - 1 ? '└' : '├'}─⋄* *${sc(n)}*`
    )
    .join('\n') +
  `\n╰──────────┈⊷`

// ---------------------------------------------------------------- menu builder
function fullMenu({ commands, session, only }) {
  const total = new Set(commands.values()).size

  const botName = /^captain-xmd$/i.test(session?.botName ?? '')
    ? 'Captain-xᴍᴅ'
    : (session?.botName || 'Captain XMD')

  const owner = session?.ownerName || 'Captain'

  const mode = session?.cfg?.mode === 'private'
    ? '𝙋𝙍𝙄𝙑𝘼𝙏𝙀'
    : '𝙋𝙐𝘽𝙇𝙄𝘾'

  const platform =
    PLATFORMS[os.platform()] ?? os.platform().toUpperCase()

  const header =
    `*╭─═══════════════⊷❍*\n` +
    `*┋ ${sc('bot name')}: ${botName}*\n` +
    `*┋ ${sc('commands')}: ${total}*\n` +
    `*┋ ${sc('platform')}: ${platform}*\n` +
    `*┋ ${sc('owner')}: ${owner}*\n` +
    `*┋ ${sc('mode')}: ${mode}*\n` +
    `*╰══════════════════⍟*`

  const sections = buildSections(commands)
    .filter((s) => !only || s.title === only)

  const footer =
    `\n\n` +
    `> 𝐏ᴏᴡᴇʀᴇᴅ 𝐁ʏ ${owner.charAt(0).toUpperCase()}${owner.slice(1)}`

  return (
    `${header}\n` +
    `${sections.map(sectionText).join('\n')}` +
    `${footer}`
  )
}

// ---------------------------------------------------------------- link buttons
const LINKS = [
  ['⛓ Join Group', GROUP_URL],
  ['⌬ Follow Channel', CHANNEL_URL]
]

const linkText = LINKS.map(([label, url]) => `${label}\n${url}`).join('\n\n')

async function sendLinkButtons(sock, jid, quoted) {
  try {
    const content = {
      interactiveMessage: proto.Message.InteractiveMessage.create({
        body: { text: '☠ *COMMUNITY ACCESS* ☠' },
        footer: { text: 'No buttons? Send .links' },
        nativeFlowMessage: {
          buttons: LINKS.map(([label, url]) => ({
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({ display_text: label, url, merchant_url: url })
          }))
        }
      })
    }
    const message = generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted })
    // WhatsApp only draws the buttons when these extra nodes are attached
    const nodes = [{
        tag: 'biz',
        attrs: {},
        content: [{
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
        }]
      }]
    // private chats also need this one, groups must not have it
    if (!jid.endsWith('@g.us')) nodes.push({ tag: 'bot', attrs: { biz_bot: '1' } })
    await sock.relayMessage(jid, message.message, { messageId: message.key.id, additionalNodes: nodes })
  } catch (error) {
    console.error('[MENU-BUTTONS-ERROR]', error.message)
    await sock.sendMessage(jid, { text: linkText }, { quoted })
  }
}

// ---------------------------------------------------------------- commands
const menuCommand = {
  name: 'menu',
  aliases: ['help', 'commands', 'allmenu', 'all', 'list'],
  category: 'General',
  description: 'Show the command menu',

  async run({ sock, jid, msg, commands, text, session }) {
    try {
      const only = String(text ?? '').trim().toLowerCase() || null

      const menu = fullMenu({
        commands,
        session: session ?? {},
        only
      })

      await sendBanner(
        sock,
        jid,
        menu,
        { quoted: msg },
        session
      )

      await sendLinkButtons(sock, jid, msg)

    } catch (error) {
      console.error('[MENU-COMMAND-ERROR]', error)

      await sock.sendMessage(jid, {
        text: '❌ Menu failed to load. Check the bot terminal.'
      }, { quoted: msg })
    }
  }
         }

export default [
  menuCommand,
  {
    name: 'links',
    category: 'General',
    description: 'Group and channel links',
    async run({ reply }) {
      await reply(linkText)
    }
  }
]
