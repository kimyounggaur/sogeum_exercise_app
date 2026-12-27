소금 양손 3D 2단계(손 초고도화) 작업 파일 (2026-12-26, 소금 대화). 기록: 프로젝트의 claude/sogeum-hands-3d-stage2.md
공용 손 v1 원본은 바꾸지 않았다. 여기서 만드는 것은 소금용 사본(hand2/)이다.

받아야 하는 것
 - 공용 손 v1(web, light): 아티팩트 d5c5812c-6c7a-40f4-8a7c-af40f6b52990의 share/. 풀기는 미니하프 아티팩트의 src/tools/dump_hand.mjs
 - 사진 피부 1(2048): 같은 아티팩트의 tex/photo1-color.jpg
 - MHR LOD1: pip install mhr --no-deps 뒤 mhr-download-assets --lod 1 (rig.npz, lod1.npz)

순서 (폴더 이름은 작업 공간의 s2/. 숫자는 mm)
 1. mhrarm.py, forearm.py   MHR 아래팔을 손목 관절과 손가락 뿌리 관절로 맞추고(관절 오차 0.3~1.5) 둘레 반지름을 잰다
    nailfit.py, nails.py    손톱 바닥 곡면과 윤곽 -> 새 손톱 판, 둘레 살의 조각(lip), 원본에서 뚝 끊긴 옆 둔덕 낮추기(taper)
    geo2.py                 손 사본: 끊긴 뼈 무게 잇기, 옛 손톱 떼기, 새 손톱, 아래팔 262까지 -> hand2/web, hand2/light (공용 손과 같은 형식)
 2. refine.py               고운 겉면. 성긴 정점을 섞는 행렬이라 어떤 자세에도 쓴다(살 면 55,595 -> 385,988. 손톱 둘레 0.2 간격)
 3. map2.py                 그림 텍셀마다 살의 자리, 쥔 자세에서 살이 늘어난 정도
    skinA.py                바탕색(사진의 큰 색만, 아래팔까지)
    skinB.py                잔주름, 땀구멍, 지문 골 (noise3.py, ridges.py는 미니하프 4단계 것)
    skinC.py L|R            손마다: 마디 주름, 손금, 접힌 살, 힘줄, 핏줄, 색, 손톱 -> tex/<손>_color.png, _height.png(0.5 = 0, 전체 2mm), _orm.png
    normal.py L R           높이 -> 노멀
 4. still3.py               Cycles 그림. python3 still3.py 이름 111 111 tip,p6 1600 1000 32 skin
 5. webtex.py, export3.py   화면용 그림(2048)과 hands.txt. 화면은 js/fine.js가 넓은 화면에서 한 번 더 나눠 그린다. export3.py의 lean은 손톱 둘레가 검은 줄로 보이지 않게 한다
 6. 검사: seams.py(자른 선과 면의 각), armcheck.py(긴 팔), SG_HAND=hand2 python3 ../stage1/verify1.py web -q (플라스틱은 SG_KIND=pvc를 함께)
    화면 검사: pagecheck2.py(그린 손과 계산한 손, 단추 전부), finecheck.py(나눠 그린 손), shot2.py(화면 찍기), compose.py(투명 그림을 바탕색에 얹기)

값을 바꾸는 곳
 손톱 길이와 폭: nails.py의 Nail.__init__ (zf = 자유연 자리, W = 폭)
 주름이 펴지고 깊어지는 정도: skinC.py의 gain()
 핏줄과 힘줄의 세기: skinC.py의 cords()
 빛: still3.py의 KEY, RIM, SIDE, FILL, ENV, EXPO
