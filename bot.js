const {
    makeWASocket,
    useMultiFileAuthState,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
} = require('@whiskeysockets/baileys');
const P = require('pino');
const express = require('express');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;

// ================== CONFIG ==================
const BOT_NAME = 'QueenCryptic MD';
const OWNER_NUMBER = '263786650143';   // owner WhatsApp (no +)
const OWNER_JID = OWNER_NUMBER + '@s.whatsapp.net';
const PREFIX = '!';   // command prefix

// ================== SESSION ==================
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, P({ level: 'silent' })),
        },
        logger: P({ level: 'silent' }),
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', ({ connection }) => {
        if (connection === 'open') {
            console.log('✅ ' + BOT_NAME + ' connected!');
        } else if (connection === 'close') {
            console.log('Connection closed, reconnecting...');
            setTimeout(startBot, 5000);
        }
    });

    // ================== MESSAGE HANDLER ==================
    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const from = msg.key.remoteJid;
        const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
        if (!text.startsWith(PREFIX)) return;

        const args = text.slice(PREFIX.length).trim().split(/ +/);
        const command = args.shift().toLowerCase();

        // ---------- Owner check (only commands that modify settings) ----------
        const isOwner = from === OWNER_JID;

        try {
            switch (command) {
                // ========== PUBLIC COMMANDS ==========
                case 'ping':
                    await sock.sendMessage(from, { text: '🏓 pong! ' + (Date.now() - msg.messageTimestamp*1000) + 'ms' });
                    break;
                case 'hello':
                    await sock.sendMessage(from, { text: `🤖 Hello! I'm ${BOT_NAME}, type ${PREFIX}menu` });
                    break;
                case 'menu':
                case 'help':
                    await sock.sendMessage(from, { text: buildMenu() });
                    break;
                case 'joke':
                    try {
                        const res = await axios.get('https://v2.jokeapi.dev/joke/Any?format=txt');
                        await sock.sendMessage(from, { text: res.data });
                    } catch { await sock.sendMessage(from, { text: '😂 Why did the bot cross the road? To serve you better!' }); }
                    break;
                case 'quote':
                    try {
                        const r = await axios.get('https://api.quotable.io/random');
                        await sock.sendMessage(from, { text: `💬 "${r.data.content}" – ${r.data.author}` });
                    } catch { await sock.sendMessage(from, { text: '“Be yourself; everyone else is already taken.” – Oscar Wilde' }); }
                    break;
                case 'fact':
                    try {
                        const r = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random');
                        await sock.sendMessage(from, { text: `🧠 ${r.data.text}` });
                    } catch { await sock.sendMessage(from, { text: 'A group of flamingos is called a flamboyance.' }); }
                    break;
                case 'owner':
                    await sock.sendMessage(from, { text: `👑 Owner: +${OWNER_NUMBER}` });
                    break;
                case 'info':
                    await sock.sendMessage(from, { text: `🤖 ${BOT_NAME}\nOwner: +${OWNER_NUMBER}\nPrefix: ${PREFIX}\nType ${PREFIX}menu` });
                    break;
                case 'calc':
                    try {
                        const expr = args.join(' ');
                        const result = eval(expr); // safe for simple math only
                        await sock.sendMessage(from, { text: `🧮 ${expr} = ${result}` });
                    } catch { await sock.sendMessage(from, { text: 'Invalid expression.' }); }
                    break;

                // ========== OWNER ONLY COMMANDS ==========
                case 'broadcast':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    if (!args.length) return sock.sendMessage(from, { text: 'Usage: !broadcast <message>' });
                    const allChats = await sock.chats.all();
                    let count = 0;
                    for (const chat of allChats) {
                        try {
                            await sock.sendMessage(chat.id, { text: '📢 *Broadcast from QueenCryptic MD:*\n' + args.join(' ') });
                            count++;
                        } catch {}
                        await new Promise(r => setTimeout(r, 200));
                    }
                    await sock.sendMessage(from, { text: `✅ Broadcast sent to ${count} chats.` });
                    break;
                case 'setname':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    const newName = args.join(' ') || BOT_NAME;
                    await sock.updateProfileName(newName);
                    await sock.sendMessage(from, { text: `✅ Profile name changed to ${newName}` });
                    break;
                case 'setstatus':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    const statusText = args.join(' ') || 'Active';
                    await sock.sendMessage('status@broadcast', { status: statusText });
                    await sock.sendMessage(from, { text: 'Status updated.' });
                    break;
                case 'setabout':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    const about = args.join(' ') || `Powered by ${BOT_NAME}`;
                    await sock.updateProfileStatus(about);
                    await sock.sendMessage(from, { text: 'About updated.' });
                    break;
                case 'block':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    const blockNum = args[0];
                    if (!blockNum) return sock.sendMessage(from, { text: 'Usage: !block <number>' });
                    await sock.updateBlockStatus(blockNum + '@s.whatsapp.net', 'block');
                    await sock.sendMessage(from, { text: `🚫 Blocked ${blockNum}` });
                    break;
                case 'unblock':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    const unblockNum = args[0];
                    if (!unblockNum) return sock.sendMessage(from, { text: 'Usage: !unblock <number>' });
                    await sock.updateBlockStatus(unblockNum + '@s.whatsapp.net', 'unblock');
                    await sock.sendMessage(from, { text: `✅ Unblocked ${unblockNum}` });
                    break;
                case 'react':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    // !react <number> <message_id> <emoji>
                    const [rnum, msgId, emoji] = args;
                    if (!rnum || !msgId || !emoji) return sock.sendMessage(from, { text: 'Usage: !react <number> <msgId> <emoji>' });
                    await sock.sendMessage(rnum + '@s.whatsapp.net', {
                        react: { text: emoji, key: { remoteJid: rnum + '@s.whatsapp.net', id: msgId, fromMe: false } }
                    });
                    await sock.sendMessage(from, { text: 'Reaction sent.' });
                    break;
                case 'eval':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    try {
                        const result = eval(args.join(' '));
                        await sock.sendMessage(from, { text: `Result: ${result}` });
                    } catch (e) { await sock.sendMessage(from, { text: 'Error: ' + e.message }); }
                    break;
                case 'restart':
                    if (!isOwner) return sock.sendMessage(from, { text: '❌ Owner only.' });
                    await sock.sendMessage(from, { text: 'Restarting...' });
                    process.exit(0);
                    break;

                default:
                    await sock.sendMessage(from, { text: `❓ Unknown command. Type ${PREFIX}menu` });
            }
        } catch (err) {
            console.error(err);
            await sock.sendMessage(from, { text: '⚠️ Command error.' });
        }
    });

    // ================== WEB ROUTE FOR PAIRING CODE ==================
    app.get('/pairing', async (req, res) => {
        if (!sock.authState.creds.registered) {
            try {
                const code = await sock.requestPairingCode(OWNER_NUMBER);
                res.send(`<h1>${BOT_NAME}</h1><p>Pairing Code: <b>${code}</b></p><p>Enter in WhatsApp → Linked Devices.</p>`);
            } catch (e) {
                res.send('Error: ' + e.message);
            }
        } else {
            res.send('<h1>Bot already linked!</h1>');
        }
    });

    app.listen(PORT, () => console.log(`🌐 Web server on port ${PORT}`));

    // Auto-request pairing code on first start
    if (!sock.authState.creds.registered) {
        try {
            const code = await sock.requestPairingCode(OWNER_NUMBER);
            console.log('\n🔑 Pairing Code:', code);
            console.log('Open WhatsApp → Linked Devices → Enter code.\n');
        } catch (e) {
            console.error('Failed to get pairing code:', e.message);
        }
    }
}

// ================== MENU TEXT ==================
function buildMenu() {
    return `╭───◉ *${BOT_NAME}* ◉───╮
│
│ 👑 *Owner Commands* (you only)
│  !broadcast, !setname, !setstatus
│  !setabout, !block, !unblock
│  !react, !eval, !restart
│
│ 🤖 *Public Commands*
│  !ping, !hello, !menu
│  !joke, !quote, !fact
│  !owner, !info, !calc
│
│ 📍 Prefix: ${PREFIX}
│ 👤 Owner: +${OWNER_NUMBER}
│
╰───────────────╯`;
}

// Start the bot
startBot();
