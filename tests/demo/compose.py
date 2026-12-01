"""Build a narrated six-minute walkthrough from the tested browser journeys."""
import json
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFont

root = Path("demo-output")
chapters = json.loads((root/"chapters.json").read_text())
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 23)
segments = []
for index, chapter in enumerate(chapters):
    prefix = root / f"{index:02d}"
    screen = Image.new("RGB", (1360, 964), "#163d30")
    screen.paste(Image.open(chapter["file"]), (0, 0))
    ImageDraw.Draw(screen).text((34, 918), chapter["title"], fill="white", font=font)
    frame = str(prefix) + "-title.png"
    screen.save(frame)
    wav = str(prefix) + ".wav"
    subprocess.run(["espeak", "-s", "132", "-f", str(prefix)+".txt", "-w", wav], check=True)
    seconds=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",wav]))
    segment = str(prefix) + ".mp4"
    subprocess.run(["ffmpeg","-loglevel","error","-y","-loop","1","-framerate","2","-i",frame,"-i",wav,"-af","apad","-t",str(max(28,seconds+2)),"-c:v","libx264","-threads","2","-tune","stillimage","-pix_fmt","yuv420p","-c:a","aac",segment],check=True)
    segments.append("file '"+Path(segment).name+"'")
listing=root/"concat.txt"
listing.write_text("\n".join(segments))
subprocess.run(["ffmpeg","-loglevel","error","-y","-f","concat","-safe","0","-i",str(listing),"-c","copy","-movflags","+faststart","EventHub-Walkthrough.mp4"],check=True)
