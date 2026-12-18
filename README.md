# ai-api-check

[English](./README.en.md)

闆跺閮ㄤ緷璧栫殑 Node.js 鍛戒护琛岃瘖鏂伐鍏凤紝涓撲负鎺掓煡甯歌鐤戦棶鑰岃璁★細**涓轰粈涔堟祻瑙堝櫒鎴?`curl` 鑳借繛涓?OpenAI / Claude锛屼絾 Claude Code / Codex CLI 鍗磋繛涓嶄笂鎴栫洿鎺ヨ秴鏃?*銆?
瀹冧細涓€娆℃€у璁′唬鐞嗙幆澧冨彉閲忓啿绐併€佹搷浣滅郴缁熶唬鐞嗕笌缁堢鍚屾鐘舵€併€乣~/.claude/settings.json` 涓?`~/.codex/config.toml` 閰嶇疆锛堢粷涓嶈鍙栦换浣?API Key锛夛紝骞堕€氳繃 **鐩磋繛 vs HTTP CONNECT vs 鍘熺敓 RFC 1928 SOCKS5** 鍚屽睆瀵规瘮娴嬭瘯 **Anthropic**銆?*OpenAI** 涓?**Google Gemini** 绔偣鐨勫垎娈靛欢杩燂紝鐩存帴鐢熸垚褰撳墠 Shell 鍙鍒剁殑淇鍛戒护鍜屽彲璐磋繘 GitHub Issue 鐨勮劚鏁?Markdown 鎶ュ憡銆?
## 涓轰粈涔堟祻瑙堝櫒鎴?`curl` 閫氫絾 AI CLI 涓嶉€?
1. **绯荤粺浠ｇ悊鏈悓姝ヨ繘缁堢**锛氭祻瑙堝櫒浼氳嚜鍔ㄨ鍙?Windows 娉ㄥ唽琛ㄦ垨 macOS `scutil --proxy` 绯荤粺浠ｇ悊锛岃€岀粓绔噷鐨?Node.js CLI 榛樿鍙湅 `HTTP_PROXY` / `HTTPS_PROXY` 鐜鍙橀噺銆?2. **`ALL_PROXY=socks5://...`**锛歚curl` 鍘熺敓鏀寔 SOCKS5锛屼絾 Node.js 鍘熺敓 `fetch` / `undici` 榛樿闇€瑕?`http://` 浠ｇ悊銆俙ai-api-check` 鍐呯疆浜嗛浂渚濊禆 RFC 1928 SOCKS5 瀹㈡埛绔紝鍙洿鎺ュ疄娴嬩綘鐨?SOCKS5 绔彛鏈韩鏄惁閫氱晠銆?3. **`HTTPS_PROXY=https://127.0.0.1:7890`**锛氱粷澶у鏁版湰鍦颁唬鐞嗙鍙ｆ帴鏀舵槑鏂?HTTP `CONNECT`锛屾妸鍗忚澶村啓鎴?`https://` 浼氬湪鎻℃墜闃舵澶辫触銆?4. **澶у皬鍐欏啿绐併€侀厤缃枃浠舵墦鏋朵笌 `NO_PROXY` 婕忛厤**锛歚HTTPS_PROXY` 涓?`https_proxy` 涓嶄竴鑷淬€乣~/.claude/settings.json` 瑕嗙洊浜嗗綋鍓嶇粓绔彉閲忥紝鎴?`NO_PROXY` 婕忔帀 `localhost` 涓?`127.0.0.1`锛岄兘浼氬鑷存湰鍦?MCP Server 涓?OAuth 鍥炶皟涓柇銆?5. **鑷畾涔?CA 璇佷功璺緞澶辨晥**锛歚NODE_EXTRA_CA_CERTS` 鎴?`SSL_CERT_FILE` 鎸囧悜浜嗕笉瀛樺湪鐨勬枃浠讹紝浼氱洿鎺ュ鑷?TLS 鏍￠獙澶辫触銆?
## 蹇€熶娇鐢?
鏃犻渶鍏嬮殕浠撳簱鎴栨墜鍔ㄩ厤缃緷璧栵紝涓€琛屽懡浠ょ洿鎺ヨ繍琛岋細

```bash
npx @anbowork/ai-api-check
```

涔熷彲浠ュ叏灞€瀹夎鍚庝娇鐢細

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

### 甯哥敤鍙傛暟

```bash
# 浠呭璁′唬鐞嗙幆澧冨彉閲忋€佺郴缁熶唬鐞嗕笌 Claude/Codex 鏈湴閰嶇疆锛堜笉鍙戣捣缃戠粶璇锋眰锛?npx @anbowork/ai-api-check --env-only

# 涓€閿敓鎴愯劚鏁忕殑 GitHub Issue 鎺掗敊 Markdown 鎶ュ憡
npx @anbowork/ai-api-check --markdown

# 鏄惧紡閫氳繃 HTTP CONNECT 鎴?SOCKS5 浠ｇ悊瀹炴祴杩為€氭€э紙璐﹀瘑鑷姩鑴辨晱锛?npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080

# 妫€娴嬭嚜瀹氫箟 API 缃戝叧鎴栦腑杞湴鍧€
npx @anbowork/ai-api-check --url https://api.openai.com/v1/models --url https://api.anthropic.com/v1/messages

# 杈撳嚭 JSON 缁撴瀯鍖栫粨鏋?npx @anbowork/ai-api-check --json
```

| 鍙傛暟 | 璇存槑 |
|---|---|
| `--env-only` | 浠呭璁＄幆澧冨彉閲忋€佺郴缁熶唬鐞嗕笌鏈湴 CLI 閰嶇疆 |
| `--url <url>` | 鎸囧畾鑷畾涔夋帰娴嬪湴鍧€锛堝彲澶氭浼犲叆锛岃鐩栭粯璁ょ洰鏍囷級 |
| `--proxy <url>` | 鏄惧紡閫氳繃鎸囧畾 `http://`銆乣https://` 鎴?`socks5://` 浠ｇ悊杩涜闅ч亾瀹炴祴 |
| `--direct-only` | 璺宠繃鑷姩浠ｇ悊 A/B 瀵规瘮锛屼粎娴嬬洿杩?|
| `--no-system-proxy` | 璺宠繃 Windows 娉ㄥ唽琛?/ macOS `scutil` 绯荤粺浠ｇ悊妫€娴?|
| `--no-config` | 璺宠繃 `~/.claude/settings.json` 涓?`~/.codex/config.toml` 瀹¤ |
| `--timeout <ms>` | 鍗曚釜鐩爣瓒呮椂姣鏁帮紝榛樿 `8000` |
| `--markdown`, `--md` | 杈撳嚭鍙洿鎺ヨ创鍒?GitHub Issue 鐨勮劚鏁?Markdown 鎶ュ憡 |
| `--json` | 杈撳嚭 JSON 鏍煎紡缁撴灉 |
| `-h`, `--help` | 鏌ョ湅甯姪 |

## 绀轰緥杈撳嚭锛堟ā鎷燂級

```text
ai-api-check v0.2.1
===================

1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7890
  ALL_PROXY                socks5://127.0.0.1:1080

  OS System Proxy (windows-registry): ENABLED -> http://127.0.0.1:7890

2. Local CLI Config Inspection (No Keys Read)
  Claude settings.json: found (no proxy/base_url env overrides)
  Codex config.toml: found (provider=default, official endpoint)

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses an https:// scheme, whereas most local proxy listeners expect http://.
         Hint: If your local proxy port speaks plain HTTP CONNECT, change the scheme from https:// to http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which curl supports but Node.js native fetch/undici does not handle natively.
         Hint: Use an http:// local proxy endpoint for Node.js CLIs, or route requests through a local HTTP CONNECT bridge.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.2ms    51.4ms   60.1ms   119.5ms
    proxy=http://127.0.0.1:7890 | tunnel=4.8ms | tls=TLSv1.3 | issuer=Google Trust Services

4. Suggested Fix Commands
  # Change HTTPS_PROXY scheme from https:// to http:// (if proxy listener expects HTTP CONNECT)
  $env:HTTPS_PROXY = "http://***:***@127.0.0.1:7890"
```

## 瀹夊叏涓庡崟娴?
- **缁濅笉瑙︾ API 瀵嗛挜**锛氫笉浼氳鍙栨垨杈撳嚭 `OPENAI_API_KEY`銆乣ANTHROPIC_API_KEY`銆乣GEMINI_API_KEY`锛屼互鍙?`~/.claude/settings.json` / `~/.codex/config.toml` 涓殑浠讳綍瀵嗛挜瀛楁銆?- **浠ｇ悊璐﹀瘑鑷姩鑴辨晱**锛氱粓绔枃鏈€丮arkdown 鎶ュ憡涓?JSON 杈撳嚭鍧囦細鎶婁唬鐞?URL 涓殑鐢ㄦ埛鍚嶅拰瀵嗙爜鏇挎崲涓?`***`銆?- **鏈湴鍗曞厓娴嬭瘯**锛氳繍琛?`npm test`锛堝叏閮ㄥ熀浜庢湰鏈哄洖鐜?HTTP銆丠TTP 浠ｇ悊涓?RFC 1928 SOCKS5 鏈嶅姟绔紝涓嶄緷璧栧缃戯級銆?
## 閰嶅鍏嶈垂缃戦〉鐗堣瘖鏂伐鍏凤紙鍏嶇櫥褰曪級

鐢?`ai-api-check` 鎺掑畬鏈湴缁堢浠ｇ悊鍚庯紝濡傛灉闇€瑕佺户缁鏌ュ嚭鍙?IP 鏄惁鍦?AI 鏀寔鍦板尯銆佹槸鍚﹀瓨鍦?DNS/WebRTC 娉勬紡锛屾垨鎵归噺娴嬭瘯浠ｇ悊杩為€氭€э紝鍙互鐩存帴浣跨敤 [AnBo 鍏嶈垂缃戠粶宸ュ叿绠盷(https://www.anbolink.com/zh/tools)锛?
- [涓绘祦 AI 鏈嶅姟鏀寔鍦板尯瀵圭収琛╙(https://www.anbolink.com/zh/tools/ai-supported-regions) 鈥?涓€灞忓姣?Claude銆丆hatGPT銆丟emini銆丟rok 鐨勫畼鏂规敮鎸佸浗瀹朵笌鍦板尯
- [AI 鍑哄彛 IP 涓?ASN 妫€娴媇(https://www.anbolink.com/zh/tools/claude-ip-check) 鈥?妫€娴嬪綋鍓嶅嚭鍙?IP 绫诲瀷銆丄SN 涓庡湴鍖哄悎瑙勬€?- [SOCKS5 / HTTP 浠ｇ悊鎵归噺妫€娴媇(https://www.anbolink.com/zh/tools/socks5-proxy-test) 鈥?涓€娆℃壒閲忔祴 20 鏉′唬鐞嗚繛閫氭€т笌寤惰繜
- [DNS 涓?WebRTC 娉勬紡妫€娴媇(https://www.anbolink.com/zh/tools/dns-leak) 鈥?鏍稿褰撳墠瑙ｆ瀽 DNS 涓庣湡瀹炲嚭鍙ｆ槸鍚︿竴鑷?
## 鐩稿叧璧勬簮

鏈」鐩敱 [AnBoWork](https://www.anbowork.com/zh) 缁存姢銆傚鏋滀綘甯屾湜鍏嶉櫎鏈湴鐜鍙橀噺涓庝唬鐞嗘帓鏌ワ紝鐩存帴浣跨敤闆嗗師鍘傝闃呫€丄PI 涓浆涓庡浐瀹氫綇瀹?IP 鍑哄彛浜庝竴浣撶殑妗岄潰 AI 宸ヤ綔鍙帮紝鍙簡瑙ｏ細

- [AnBoWork 涓枃瀹樼綉](https://www.anbowork.com/zh)
- [Claude Code 妗岄潰鍥惧舰鐣岄潰鏂规](https://www.anbowork.com/zh/claude-code-gui)
- [Codex API 涓浆鏂规](https://www.anbowork.com/zh/codex-relay)
- [Claude 鍥哄畾浣忓畢 IP 鍑哄彛鏂规](https://www.anbowork.com/zh/claude-fixed-ip)

## 寮€婧愬崗璁?
[MIT](./LICENSE)
