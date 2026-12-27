소금 양손 3D 3단계(전통 소금 GLB) 작업 파일 (2026-12-26, 소금 대화). 기록: 프로젝트의 claude/sogeum-hands-3d-stage3.md
앞 단계의 결과를 받아 쓴다: 자세(src/stage1), 고운 손과 4K 피부(src/stage2). 작업 공간의 폴더는 s3/이고, 이름 끝의 .txt만 떼면 된다.

받는 사람이 쓰는 것
 - js/sogeum-rig.js          손가락을 지공 여섯 개로 움직이는 코드(three.js). 이 화면도 같은 파일을 쓴다
 - src/stage3/fingerings.json 44음의 운지, 부는법, 적는 음과 실제 소리, 클립과 파일 이름
 - src/stage3/spec.md.txt     사양서(전달한 묶음의 사양.md)
 - glb/Sogeum_Trad_Hands_web.glb.txt  앱용 GLB를 base64 글자로 바꾼 것. 나머지 GLB는 대화로 보낸 zip에만 있다

순서 (길이는 계산에서 mm, 파일에서 m)
 1. tube3.py      악기 형상. 도면의 굵기에 마디 턱, 쌍골 홈, 둥글린 지공 테두리, 실 감개를 더한다. LOD는 master와 web
    bamboo3.py    대나무 8K, 관 속, 실의 그림. contact.py는 손이 닿는 자리를 찾아 마디와 홈을 피하게 한다
    handtex.py    손 그림: 블렌더용 4K, 앱용 2K, 팔 끝의 투명도 조각
 2. rig.py        기준 자세 = 지공을 모두 막은 자세. 살 = 뼈 x [기준 + release_i + open_i + pair45]
    parts.py      손 한쪽을 GLB에 담는다(뼈대 있는 것 rig, 멈춘 것 still)
    notes.py      운지표(제작한 운지표의 자료)를 음마다 하나씩 편다. 이 자료가 없으면 fingerings.json의 notes를 읽게 바꾼다
    clips.py      운지 15가지, 여닫기 6개, 향악계와 당악계 차례로 짚기
 3. python3 build3.py tube hands master      악기, 한 손 둘, 블렌더용
    python3 web3.py web stills               앱용(압축 전)과 운지별 15개. simp.py와 simplify.mjs가 고운 겉면에서 정점을 골라 줄인다
    node pack.mjs web_raw.glb 결과.glb       앱용 압축(양자화, meshopt)
    python3 data.py                          fingerings.json
 4. 검사: validate.mjs(규격), evalglb.py(파일을 규격대로 다시 계산), blcheck.py와 blstill.py(블렌더), three.mjs와 threecheck.py(three.js), rigtest.mjs(sogeum-rig.js)
 5. 그림: still4.py(4K 피부와 새 악기), sheet.py(운지별 GLB 15개를 그대로), pagebamboo.py(화면 위쪽 관의 그림)
 6. PNG(2026-12-26 오후): views4.py(네 시점), python3 png4.py v1,v2,v3,v4 all(운지 15 x 시점 4, 한 장에 2.5~4.5분, 이미 있는 그림은 건너뛴다)
    cards.py(44음에 이름과 지공 적기), piece4.py와 stack4.py(악기만, 겹쳐 쓰는 조각), tex4.py(무손실 재질 그림), pack4.py shrink notes clear tex(줄이고 묶기)
    검사: ref4.mjs(앱용 GLB를 같은 카메라로 찍기), pngcheck.py(그림마다 가장 닮은 운지가 이름과 같은지). 전달한 안내는 pictures.md.txt

자세가 바뀌면(강사 답) 1단계의 shapes2_trad.json을 다시 풀고, 바뀐 손의 피부를 2단계에서 다시 구운 뒤 3번부터 되풀이한다. 전체에 4분쯤 걸린다.

값을 바꾸는 곳
 손가락이 움직이는 시간과 음 사이: clips.py의 MOVE, STEP
 눌린 살이 펴지는 빠르기: build3.py의 TR
 앱용 삼각형 수: web3.py의 lights(n)
 앱용 그림의 크기와 화질: web3.py의 handtex, tubetex
