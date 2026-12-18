from py_dsp.filters.design import design


def generate(config):
    stages=[]
    coeff=design(config)
    for b in config.blocks:
        if b.kind=="filter" and not config.bypass:
            for i,row in enumerate(coeff):
                b0,b1,b2,_,a1,a2=map(repr,map(float,row))
                stages.extend(["{",f"    double y = ({b0})*x + s->delay[{i}][0];",
                   f"    s->delay[{i}][0] = ({b1})*x - ({a1})*y + s->delay[{i}][1];",
                   f"    s->delay[{i}][1] = ({b2})*x - ({a2})*y;","    x = y;","}"])
        elif b.kind=="gain":stages.append(f"x *= {b.value!r};")
        elif b.kind=="offset":stages.append(f"x += {b.value!r};")
        elif b.kind=="rectify":stages.append("x = fabs(x);")
    return ("#ifndef EIE_FLOAT_PIPELINE_H\n#define EIE_FLOAT_PIPELINE_H\n#include <math.h>\n"
        f"#define EIE_SAMPLE_RATE {config.fs}\ntypedef struct {{ double delay[{len(coeff)}][2]; }} eie_pipeline;\n"
        "static inline double eie_process(eie_pipeline *s, double x) {\n    (void)s;\n    "+
        "\n    ".join(stages)+"\n    return x;\n}\n#endif\n")


VERIFY="""#include "pipeline.h"
#include <stdio.h>
int main(void) {
    FILE *f=fopen("reference.csv","r");
    if(!f) return 1;
    char line[256];
    if(!fgets(line,sizeof line,f)) return 1;
    eie_pipeline s={0};
    unsigned count=0;
    while(fgets(line,sizeof line,f)) {
        double x,y;
        if(sscanf(line,"%lf,%lf",&x,&y)!=2) return 2;
        double actual=eie_process(&s,x);
        if(!isfinite(actual) || fabs(actual-y)>1e-10+1e-9*fabs(y)) return 3;
        ++count;
    }
    fclose(f);
    return count==128 ? 0 : 4;
}
"""
