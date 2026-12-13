/* Sách cho bé. Sau "=" phải là JSON chuẩn (tao_giong.py đọc file này để tạo giọng đọc).
   Mọi câu trong ô "doc" / "het" đều được đọc bằng giọng cô; sửa câu xong chạy lại tao_giong.py.
   Ý tưởng lấy từ cách làm của các sách tranh (sách theo chữ cái có một nhân vật dẫn chuyện; sách hình bánh,
   thêm từng lớp; sách tìm đồ trong tranh có bảng tìm và thẻ màu ở mép; sách "bạn có biết" có chú chuột dẫn đường).
   Nội dung, câu chữ và hình trong app là của riêng app. */
window.SACH = [
  {
    "id": "gau_nau", "kieu": "chu", "ten": "Gấu Nâu học chữ", "bia": "🐻", "mau": "#8d6e63",
    "doc": ["Gấu Nâu học chữ!", "Gấu Nâu đi dạo trong rừng. Mình đi cùng Gấu Nâu nha!"],
    "het": "Gấu Nâu buồn ngủ rồi. Chúc bé ngủ ngon nha!",
    "trang": [
      {"chu": "a", "tu": "áo", "anh": "👕", "doc": "Áo! Gấu Nâu mặc áo ấm."},
      {"chu": "ă", "tu": "ăn", "anh": "🍚", "doc": "Ăn! Gấu Nâu ăn cơm no căng bụng."},
      {"chu": "â", "tu": "cân", "anh": "⚖️", "doc": "Cân! Gấu Nâu nặng quá chừng."},
      {"chu": "b", "tu": "bò", "anh": "🐄", "doc": "Bò! Bò kêu ò ò."},
      {"chu": "c", "tu": "cá", "anh": "🐟", "doc": "Cá! Cá bơi tung tăng."},
      {"chu": "d", "tu": "dê", "anh": "🐐", "doc": "Dê! Dê kêu be be."},
      {"chu": "đ", "tu": "đèn", "anh": "💡", "doc": "Đèn! Đèn sáng trưng."},
      {"chu": "e", "tu": "em bé", "anh": "👶", "doc": "Em bé! Em bé cười khúc khích."},
      {"chu": "ê", "tu": "ếch", "anh": "🐸", "doc": "Ếch! Ếch nhảy ộp ộp."},
      {"chu": "g", "tu": "gà", "anh": "🐔", "doc": "Gà! Gà gáy ò ó o."},
      {"chu": "h", "tu": "hoa", "anh": "🌸", "doc": "Hoa! Hoa thơm quá chừng."},
      {"chu": "i", "tu": "khỉ", "anh": "🐒", "doc": "Khỉ! Khỉ leo cây thoăn thoắt."},
      {"chu": "k", "tu": "kem", "anh": "🍦", "doc": "Kem! Kem mát lạnh."},
      {"chu": "l", "tu": "lá", "anh": "🍃", "doc": "Lá! Lá rơi xào xạc."},
      {"chu": "m", "tu": "mèo", "anh": "🐱", "doc": "Mèo! Mèo kêu meo meo."},
      {"chu": "n", "tu": "nho", "anh": "🍇", "doc": "Nho! Chùm nho ngọt lịm."},
      {"chu": "o", "tu": "ong", "anh": "🐝", "doc": "Ong! Ong bay vo ve."},
      {"chu": "ô", "tu": "ốc", "anh": "🐌", "doc": "Ốc! Ốc sên bò chậm rì."},
      {"chu": "ơ", "tu": "ớt", "anh": "🌶️", "doc": "Ớt! Ớt cay xè."},
      {"chu": "p", "tu": "pin", "anh": "🔋", "doc": "Pin! Pin cho đồ chơi chạy."},
      {"chu": "q", "tu": "quà", "anh": "🎁", "doc": "Quà! Gấu Nâu được quà, vui quá!"},
      {"chu": "r", "tu": "rùa", "anh": "🐢", "doc": "Rùa! Rùa bò chầm chậm."},
      {"chu": "s", "tu": "sao", "anh": "⭐", "doc": "Sao! Sao sáng lấp lánh."},
      {"chu": "t", "tu": "táo", "anh": "🍎", "doc": "Táo! Táo đỏ giòn giòn."},
      {"chu": "u", "tu": "cú", "anh": "🦉", "doc": "Cú! Cú mèo mở mắt tròn xoe."},
      {"chu": "ư", "tu": "sư tử", "anh": "🦁", "doc": "Sư tử! Sư tử gầm thật to."},
      {"chu": "v", "tu": "voi", "anh": "🐘", "doc": "Voi! Voi đi lắc lư."},
      {"chu": "x", "tu": "xe", "anh": "🚗", "doc": "Xe! Xe chạy bim bim."},
      {"chu": "y", "tu": "y tá", "anh": "👩‍⚕️", "doc": "Y tá! Cô y tá hiền ghê."}
    ]
  },
  {
    "id": "banh_kem", "kieu": "banh", "ten": "Bánh kem của bé", "bia": "🧁", "mau": "#f06292",
    "doc": ["Bánh kem của bé!", "Bánh còn trống trơn. Mình cùng trang trí bánh nha!"],
    "het": "Hết bánh rồi! Ngon quá đi thôi!",
    "trang": [
      {"anh": "🍓", "doc": "Thêm dâu tây đỏ au!"},
      {"anh": "🍫", "doc": "Thêm sô cô la thơm phức!"},
      {"anh": "🍒", "doc": "Thêm trái anh đào tròn xoe!"},
      {"anh": "🍬", "doc": "Thêm viên kẹo ngọt ngào!"},
      {"anh": "🍌", "doc": "Thêm chuối vàng ươm!"},
      {"anh": "🌟", "doc": "Thêm ngôi sao lấp lánh!"},
      {"anh": "🕯️", "nen": true, "doc": "Cắm cây nến lên bánh nè!"},
      {"thoi": true, "doc": "Bé thổi nến nha! Chạm vào ngọn lửa, phù!", "xong": "Hoan hô! Chúc mừng sinh nhật bé!"},
      {"an": true, "doc": "Ăn bánh thôi! Bé chạm vào bánh nha!", "xong": "Măm măm! Ngon quá!"}
    ]
  },
  {
    "id": "tim_tranh", "kieu": "tim", "ten": "Bé tìm thấy không?", "bia": "🔎", "mau": "#29b6f6",
    "doc": ["Bé tìm thấy không?", "Mỗi trang có nhiều đồ vật. Bé tìm giúp cô nha!"],
    "het": "Bé tìm giỏi quá! Hẹn gặp lại nha!",
    "trang": [
      {"canh": "bep", "doc": "Đây là nhà bếp.", "mau": "#ef5350",
       "trang_tri": [["🕰️", 14, 16, 56], ["🧂", 78, 47, 38]],
       "vat": [
         {"ten": "cái chảo", "anh": "🍳", "x": 22, "y": 52},
         {"ten": "ly sữa", "anh": "🥛", "x": 47, "y": 40},
         {"ten": "trái chuối", "anh": "🍌", "x": 66, "y": 72},
         {"ten": "cái muỗng", "anh": "🥄", "x": 84, "y": 22},
         {"ten": "ổ bánh mì", "anh": "🥖", "x": 36, "y": 80},
         {"ten": "nồi canh", "anh": "🍲", "x": 60, "y": 18}
       ]},
      {"canh": "cong_vien", "doc": "Đây là công viên.", "mau": "#66bb6a",
       "trang_tri": [["☁️", 20, 12, 70], ["☁️", 62, 8, 56], ["🌼", 12, 88, 34], ["🌷", 88, 84, 34]],
       "vat": [
         {"ten": "ông mặt trời", "anh": "☀️", "x": 86, "y": 14},
         {"ten": "cái cây", "anh": "🌳", "x": 16, "y": 50},
         {"ten": "trái bong bóng", "anh": "🎈", "x": 44, "y": 26},
         {"ten": "con chó", "anh": "🐕", "x": 54, "y": 74},
         {"ten": "con bướm", "anh": "🦋", "x": 70, "y": 44},
         {"ten": "trái banh", "anh": "⚽", "x": 30, "y": 82}
       ]},
      {"canh": "bien", "doc": "Đây là biển.", "mau": "#29b6f6",
       "trang_tri": [["☁️", 28, 10, 60], ["🌊", 64, 50, 50]],
       "vat": [
         {"ten": "chiếc thuyền", "anh": "⛵", "x": 74, "y": 26},
         {"ten": "con cá", "anh": "🐠", "x": 30, "y": 50},
         {"ten": "con bạch tuộc", "anh": "🐙", "x": 52, "y": 60},
         {"ten": "con cua", "anh": "🦀", "x": 20, "y": 84},
         {"ten": "vỏ sò", "anh": "🐚", "x": 62, "y": 86},
         {"ten": "ông mặt trời", "anh": "☀️", "x": 12, "y": 14}
       ]},
      {"canh": "nong_trai", "doc": "Đây là nông trại.", "mau": "#ffa726",
       "trang_tri": [["☁️", 48, 10, 60], ["🌾", 90, 64, 44], ["🌾", 8, 70, 44]],
       "vat": [
         {"ten": "ngôi nhà", "anh": "🏡", "x": 22, "y": 32},
         {"ten": "con bò", "anh": "🐄", "x": 66, "y": 56},
         {"ten": "con gà", "anh": "🐔", "x": 30, "y": 74},
         {"ten": "con heo", "anh": "🐷", "x": 82, "y": 82},
         {"ten": "con vịt", "anh": "🦆", "x": 50, "y": 84},
         {"ten": "máy cày", "anh": "🚜", "x": 76, "y": 30}
       ]}
    ]
  },
  {
    "id": "ban_co_biet", "kieu": "biet", "ten": "Bạn có biết?", "bia": "🦒", "mau": "#9575cd",
    "doc": ["Bạn có biết?", "Chuột Nhắt dẫn bé đi xem các bạn thú lạ nha!"],
    "het": "Bé biết nhiều quá rồi! Hẹn gặp lại các bạn thú nha!",
    "trang": [
      {"ten": "hươu cao cổ", "anh": "🦒", "nen": "#fff3c4", "doc": "Hươu cao cổ có cái cổ dài thật là dài, ăn lá trên ngọn cây."},
      {"ten": "chuột túi", "anh": "🦘", "nen": "#ffe0c2", "doc": "Chuột túi nhảy tưng tưng, có cái túi để bế con."},
      {"ten": "con nhím", "anh": "🦔", "nen": "#e8f5d0", "doc": "Con nhím có lông nhọn như kim. Sợ là nhím cuộn tròn lại."},
      {"ten": "chim cánh cụt", "anh": "🐧", "nen": "#ddf1ff", "doc": "Chim cánh cụt đi lạch bạch, nhưng bơi rất giỏi."},
      {"ten": "chim hồng hạc", "anh": "🦩", "nen": "#ffe1ec", "doc": "Chim hồng hạc màu hồng, đứng một chân mà ngủ."},
      {"ten": "con bạch tuộc", "anh": "🐙", "nen": "#d9f0ff", "doc": "Bạch tuộc có tám cái chân. Bé đếm thử nha!"},
      {"ten": "con lười", "anh": "🦥", "nen": "#e6f2d6", "doc": "Con lười treo mình trên cây, đi chậm ơi là chậm."},
      {"ten": "con rái cá", "anh": "🦦", "nen": "#dff4f7", "doc": "Rái cá nằm ngửa trên mặt nước, ôm bụng ăn sò."},
      {"ten": "con cá sấu", "anh": "🐊", "nen": "#e3f3dc", "doc": "Cá sấu có cái miệng to, hàm răng thật nhiều."},
      {"ten": "con hà mã", "anh": "🦛", "nen": "#e9e4f5", "doc": "Hà mã thích ngâm mình dưới nước cả ngày."},
      {"ten": "con cá voi", "anh": "🐳", "nen": "#d6ecff", "doc": "Cá voi to lắm, phun nước lên cao như vòi sen."},
      {"ten": "con vẹt", "anh": "🦜", "nen": "#fff0d6", "doc": "Con vẹt nhiều màu, biết bắt chước tiếng người nói."}
    ]
  }
];
