"""Build the local PDF. Drafts only contain pages for which evidence is available."""
import sys
from book.layout import *
from book.agency import depth,attributed,coverage
from book.chains import activation,activity,reading,direction
from book.early import route,feedback,signal,wording

def main():
    proof='--proof' in sys.argv
    chapters=[route,feedback,signal,wording,activation,activity,reading,coverage,depth,attributed,direction]
    if not proof:raise RuntimeError('The full clock panel is still pending.')
    file=TEMP/'Desire-Proof.pdf' if proof else OUTPUT
    file.parent.mkdir(parents=True,exist_ok=True)
    b=Report(file,len(chapters),proof)
    for section in chapters:section(b)
    b.end()
    print(file,len(chapters),'pages')
if __name__=='__main__':main()
