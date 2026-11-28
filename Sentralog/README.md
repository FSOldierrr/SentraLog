# Sentralog

Sentralog, Discord sunucularındaki olayları seçtiğiniz tek kanala kaydeder ve şüpheli hareketleri dört seviyede derecelendirir. Sunucu başına Türkçe veya İngilizce çalışır. Bot herhangi bir moderasyon işlemi uygulamaz.

## Kurulum

1. Node.js kurun. SQLite sürücüsü Node.js 20 ve 22–25 sürümlerini destekler. Node.js 22 veya 24 LTS kullanabilirsiniz.
2. [Discord Developer Portal](https://discord.com/developers/applications) üzerinden bir uygulama oluşturun. **General Information** sayfasından **Application ID** değerini, **Bot** sayfasından bot token’ını alın.
3. **Bot → Privileged Gateway Intents** altında **Server Members Intent** ve **Message Content Intent** seçeneklerini açın.
4. **Installation → Guild Install** altında `bot` ve `applications.commands` kapsamlarını seçin. Botu aşağıdaki izinlerle sunucuya davet edin.

| Discord izni | Kullanım |
| --- | --- |
| View Channels | Kaynak kanalları görmek ve log kanalına erişmek |
| Send Messages | Log kanalına mesaj göndermek |
| Embed Links | Log embed’lerini göndermek |
| Attach Files | Toplu mesaj silme dökümünü göndermek |
| Read Message History | Mesaj geçmişine erişmek |
| View Audit Log | İşlemi yapanı eşleştirmek ve webhook ile davet kayıtlarını almak |

PowerShell’de proje dizininden çalıştırın.

```powershell
npm ci
Copy-Item .env.example .env
```

`.env` dosyasını doldurun.

```dotenv
DISCORD_TOKEN=Discord_bot_tokeniniz
CLIENT_ID=Discord_uygulama_kimliginiz
BOT_NAME=
```

`BOT_NAME` boşsa log altbilgisinde **Log Bot** kullanılır. Discord profilindeki bot adı Developer Portal üzerinden yönetilir.

```powershell
npm start
```

Sunucuda **Yönetici** iznine sahip bir hesapla `/setup` çalıştırın ve dili seçin. Ardından Türkçe için `/log-kanalı`, İngilizce için `/log-channel` komutuyla bir metin veya duyuru kanalı seçin. Test mesajı başarılı olunca kanal kaydedilir. `/setup` panelinde bir kategori açın ve kaydedilecek olayları tek tek seçin. Bir kategorideki tüm kayıtları kapatmak için seçimleri temizleyin. Önceki kategori ayarları, olay seçimleri değiştirilene kadar uygulanır. SQLite ayarlarını içeren `data/sentralog.sqlite` dosyası yeniden başlatmalar arasında korunur.

**Moderasyon** kategorisinde uyarı ve jail için sunucunuzda bu işlemlerde kullanılan rolleri seçin. Uyarı rolü verildiğinde uyarı, jail rolü verildiğinde veya alındığında jail veya jail kaldırma kaydı oluşur. Başka bir botun kendi veritabanında tuttuğu ve rol değişikliği oluşturmayan uyarılar veya jail işlemleri Discord üzerinden görünmez. Discord AutoMod olaylarının erişimi için bota **Sunucuyu Yönet (Manage Server)** izni verin.

## Loglar ve şüphe uyarıları

- Bot, denetim kaydı olan olayları yaklaşık bir saniye sonra hedef ve aksiyon türüyle eşleştirir. Discord bazı kayıtları birleştirir. Bireysel ses taşıma ve bağlantı kesme hedefleri Discord tarafından her zaman verilmez. Eşleşme kurulamazsa yapan kişi bilinmiyor olarak görünür.
- Kick ayrımı, webhook oluşturma ve yönetim kaynaklı davet kayıtları için **View Audit Log** gerekir. Davetlerin doğrudan Gateway bildirimleri için Discord kaynak kanalda **Manage Channels** ister. Bot, bu izin verilmediğinde davet oluşturma ve silme için Denetim Kaydını kullanır. Otomatik süresi dolan davetler bu kayıtta yer almayabilir.
- Önbellekte bulunmayan silinmiş mesajlar için içerik uyarısı gösterilir. Eski mesaj içeriği bot yeniden başlatıldığında tekrar elde edilemeyebilir.
- Şüphe eşikleri 30 saniyelik kayan pencereye göre hesaplanır. Her sunucuda uyarı türü başına 60 saniye bekleme süresi vardır. Aynı sürede Kritik eşiğine ulaşılırsa mevcut özet güncellenir. Kategori kapalıyken de eşik kontrolü sürer.

`npm test` ile yerel testleri çalıştırabilirsiniz.

[Discord Gateway olayları](https://docs.discord.com/developers/events/gateway-events) · [Discord Denetim Kaydı](https://docs.discord.com/developers/resources/audit-log) · [Discord uygulama komutları](https://docs.discord.com/developers/interactions/application-commands)

