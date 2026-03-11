import Image, { type ImageProps } from "next/image";
import { Button } from "@repo/ui/button";
import styles from "./page.module.css";

type Props = Omit<ImageProps, "src"> & {
  srcLight: string;
  srcDark: string;
};

const ThemeImage = (props: Props) => {
  const { srcLight, srcDark, ...rest } = props;

  return (
    <>
      <Image {...rest} src={srcLight} className="imgLight" />
      <Image {...rest} src={srcDark} className="imgDark" />
    </>
  );
};

export default function Home() {
  return (
    <div className={"flex flex-col gap-4 items-center justify-center h-screen bg-red-500"}>
      <h1 className="text-4xl font-bold">Welcome to the docs</h1>
      <p className="text-lg text-gray-600">This is the docs page</p>
    </div>
  );
}
