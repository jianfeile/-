# One-off: adds head / form / alt strings to src/i18n.json (idempotent).
import json,io
p='src/i18n.json'; d=json.load(open(p,encoding='utf-8'))
X={
'fr':{
 'title':"Mariage en croisière sur la Seine à Paris, dès 999 € | PZ Wedding",
 'desc':"Cérémonie symbolique, cocktail et photos de mariage à bord d'un bateau sur la Seine, face à la tour Eiffel. Séances photo de couple à Paris et robes de mariée. Devis gratuit.",
 'ogTitle':"Dites oui au fil de l'eau — mariage en croisière sur la Seine",
 'ogDesc':"Cérémonie symbolique à bord, décoration et livre de mariage, à partir de 999 €. Photos de couple à Paris et robes de mariée à l'atelier.",
 'siteDesc':"Mariages en croisière sur la Seine, photos de couple à Paris et robes de mariée.",
 'ftPrivacy':"Confidentialité",'ftLegal':"Mentions légales",'cIg':"Instagram",'ckLabel':"Cookies",
 'errName':"Indiquez votre nom.",'errContact':"Indiquez un e-mail ou un numéro de téléphone valide, pour que nous puissions vous répondre.",
 'errDate':"La date souhaitée est déjà passée.",'errRate':"Trop de demandes en peu de temps. Réessayez plus tard ou écrivez-nous sur WhatsApp.",
 'errSend':"L'envoi n'a pas abouti. Réessayez, ou écrivez-nous sur WhatsApp : rien n'est perdu.",
 'sending':"Envoi…",'waDate':"Date",'waGuests':"Invités",'waHead':"Demande de devis",
 'back':"Retour à l'accueil",
 'alt':{'hero':"Un bateau de croisière sur la Seine au coucher du soleil",'e1':"La tour Eiffel et la Seine au crépuscule",'e2':"Deux mains jointes, manche de dentelle",'e3':"Table fleurie avec bougies",'brk':"Paris et la tour Eiffel vus du ciel au coucher du soleil",'l1':"La tour Eiffel vue du Trocadéro au coucher du soleil",'l2':"La Seine et les toits de Paris",'l3':"La pyramide du Louvre de nuit",'l4':"Façades haussmanniennes vues d'une fenêtre",'l5':"Rue pavée avec la tour Eiffel au fond",'i1':"Bouquet de roses tenu par la mariée",'i2':"Alliances posées sur des roses",'i3':"Mains des mariés, alliances et fleurs",'i4':"Les mariés et le bouquet",'i5':"Pièce montée décorée de roses",'i6':"Table de réception vue de dessus",'i7':"Le marié et la mariée, bouquet de roses",'r1':"Mariée de dos en robe de dentelle devant une fenêtre",'r2':"Robe de mariée sur un mannequin",'qr':"QR code WeChat de PZ Wedding"}},
'en':{
 'title':"Seine River Cruise Wedding in Paris, from €999 | PZ Wedding",
 'desc':"A symbolic ceremony, cocktail and wedding photos aboard a boat on the Seine, facing the Eiffel Tower. Couple photo shoots in Paris and bridal dresses. Free written quote.",
 'ogTitle':"Say “I do” on the Seine — cruise weddings in Paris",
 'ogDesc':"Symbolic ceremony on board, decoration and a wedding album, from €999. Couple photo shoots in Paris and bridal dresses at our atelier.",
 'siteDesc':"Cruise weddings on the Seine, couple photo shoots in Paris and bridal dresses.",
 'ftPrivacy':"Privacy",'ftLegal':"Legal notice",'cIg':"Instagram",'ckLabel':"Cookies",
 'errName':"Please enter your name.",'errContact':"Please enter a valid email address or phone number so we can reply.",
 'errDate':"That date is already in the past.",'errRate':"Too many requests in a short time. Please try again later or message us on WhatsApp.",
 'errSend':"Your request could not be sent. Please try again, or message us on WhatsApp — nothing is lost.",
 'sending':"Sending…",'waDate':"Date",'waGuests':"Guests",'waHead':"Quote request",
 'back':"Back to the home page",
 'alt':{'hero':"A cruise boat on the Seine at sunset",'e1':"The Eiffel Tower and the Seine at dusk",'e2':"Two hands joined, a lace sleeve",'e3':"A table set with flowers and candles",'brk':"Paris and the Eiffel Tower from above at sunset",'l1':"The Eiffel Tower seen from the Trocadéro at sunset",'l2':"The Seine and the rooftops of Paris",'l3':"The Louvre pyramid at night",'l4':"Haussmann façades seen from a window",'l5':"A cobbled street with the Eiffel Tower behind",'i1':"A bouquet of roses held by the bride",'i2':"Wedding rings resting on roses",'i3':"The couple's hands, rings and flowers",'i4':"The couple and the bouquet",'i5':"A tiered cake decorated with roses",'i6':"A reception table seen from above",'i7':"The groom and the bride with a bouquet of roses",'r1':"A bride in a lace dress, seen from behind, by a window",'r2':"A wedding dress on a mannequin",'qr':"PZ Wedding WeChat QR code"}},
'zh':{
 'title':"巴黎塞纳河游船婚礼，999 欧元起｜PZ Wedding",
 'desc':"在塞纳河的游船上办一场仪式：埃菲尔铁塔作背景，仪式、布置和婚礼相册都由我们准备。另有巴黎情侣旅拍和婚纱试穿，免费书面报价，可用中文沟通。",
 'ogTitle':"在塞纳河上说“我愿意”｜巴黎游船婚礼",
 'ogDesc':"船上象征性仪式、布置和婚礼相册，999 欧元起。也可预约巴黎情侣旅拍和婚纱试穿。",
 'siteDesc':"塞纳河游船婚礼、巴黎情侣旅拍和婚纱。",
 'ftPrivacy':"隐私政策",'ftLegal':"法律声明",'cIg':"Instagram",'ckLabel':"Cookie",
 'errName':"请填写姓名。",'errContact':"请填写有效的邮箱或电话，方便我们回复你。",
 'errDate':"这个日期已经过去了。",'errRate':"短时间内提交次数过多，请稍后再试，或直接用 WhatsApp、微信联系我们。",
 'errSend':"提交没有成功。请再试一次，或直接用 WhatsApp、微信联系我们，填写的内容不会丢失。",
 'sending':"正在发送…",'waDate':"日期",'waGuests':"人数",'waHead':"咨询报价",
 'back':"返回首页",
 'alt':{'hero':"日落时分塞纳河上的游船",'e1':"黄昏时的埃菲尔铁塔和塞纳河",'e2':"牵在一起的两只手，蕾丝袖口",'e3':"摆着鲜花和蜡烛的餐桌",'brk':"日落时从空中看巴黎和埃菲尔铁塔",'l1':"日落时从特罗卡德罗看埃菲尔铁塔",'l2':"塞纳河与巴黎的屋顶",'l3':"夜晚的卢浮宫金字塔",'l4':"从窗口看到的奥斯曼式建筑",'l5':"石板路尽头的埃菲尔铁塔",'i1':"新娘手中的玫瑰捧花",'i2':"放在玫瑰上的婚戒",'i3':"新人的手、婚戒和鲜花",'i4':"新人和捧花",'i5':"用玫瑰装饰的多层蛋糕",'i6':"俯拍的宴会餐桌",'i7':"新郎、新娘和玫瑰捧花",'r1':"窗前穿蕾丝婚纱的新娘背影",'r2':"人台上的婚纱",'qr':"PZ Wedding 微信二维码"}}}
for l in X: d[l].update(X[l])
json.dump(d,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
print({l:len(d[l]) for l in d})
